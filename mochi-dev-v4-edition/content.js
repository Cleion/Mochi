// Mochi on the page: character, draft recovery, form filling, word explanations.
(() => {
  if (window.top !== window || window.__mochi) return;
  window.__mochi = true;

  const send = m => { try { return chrome.runtime.sendMessage(m).catch(() => null); } catch { return Promise.resolve(null); } };
  const pageKey = () => 'd:' + location.origin + location.pathname + location.search + (location.hash.startsWith('#/') ? location.hash : '');
  let cfg, key = pageKey(), pending = null, timer = 0, dirty = false;
  const touched = new Map(); // element -> field id
  let drag = null; // set while Mochi is being dragged
  const hooks = {}, emit = (name, ...a) => hooks[name]?.(...a);
  let clickHook = null, keepHook = null, dropHook = null, started;
  const ready = new Promise(r => (started = r));

  // ---------- which fields are safe to remember ----------
  const SECRET = /pass(word|wd|code)?\b|passw|pwd|\botp\b|one.?time|cvv|cvc|card.?(num|no)|cc.?(num|exp|csc)|credit|debit|iban|ifsc|routing|account.?(num|no)|\bssn\b|social.?security|aadh?aa?r|\bpan.?(num|no|card)?\b|passport|\bpin\b|secret|token|api.?key|security.?(code|answer)|\bupi\b/i;
  const TYPES = new Set(['', 'text', 'search', 'email', 'tel', 'url', 'number', 'date', 'datetime-local', 'month', 'week', 'time', 'checkbox', 'radio']);
  const labelOf = el => [...(el.labels || [])].map(l => l.textContent).join(' ');
  const hints = el => [el.name, el.id, el.getAttribute('autocomplete'), el.getAttribute('aria-label'), el.placeholder, labelOf(el)]
    .filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
  const luhn = v => {
    const d = v.replace(/[ -]/g, '');
    if (!/^\d{13,19}$/.test(d)) return false;
    return [...d].reverse().reduce((s, c, i) => s + (i % 2 ? (c * 2 > 9 ? c * 2 - 9 : c * 2) : +c), 0) % 10 === 0;
  };
  const isEditor = el => el.isContentEditable && !el.parentElement?.isContentEditable;
  const eligible = el => {
    if (!el || el === host) return false;
    if (isEditor(el)) return !SECRET.test(hints(el));
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return false;
    if (el.tagName === 'INPUT' && !TYPES.has((el.getAttribute('type') || '').toLowerCase())) return false;
    const auto = el.getAttribute('autocomplete') || '';
    return !/cc-|password|one-time-code/.test(auto) && !SECRET.test(hints(el));
  };
  const allFields = () => [...document.querySelectorAll('input,textarea,select,[contenteditable]:not([contenteditable="false"])')].filter(eligible);
  const signature = el => [el.tagName, el.type || '', el.name || '', el.id || '', el.getAttribute('aria-label') || '', el.placeholder || '',
    el.type === 'radio' || el.type === 'checkbox' ? el.value : ''].join('|');
  const idOf = (el, list = allFields()) => {
    const sig = signature(el);
    return sig + '#' + list.filter(x => signature(x) === sig).indexOf(el);
  };
  const read = el => isEditor(el) ? el.innerText
    : el.type === 'checkbox' || el.type === 'radio' ? el.checked
    : el.multiple ? [...el.selectedOptions].map(o => o.value) : el.value;

  function write(el, v) {
    if (isEditor(el)) el.innerText = v; // plain text only: never inject saved HTML
    else if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== v) el.click(); return; }
    else if (el.multiple) [...el.options].forEach(o => (o.selected = v.includes(o.value)));
    else {
      // Native setter, so React and similar frameworks notice the change.
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const draftsOn = () => cfg.drafts && !cfg.noDraftSites.includes(location.hostname) && !chrome.extension.inIncognitoContext;

  function flush() {
    clearTimeout(timer); timer = 0;
    if (!touched.size || !draftsOn()) return;
    // Old unrestored work stays; fields touched now replace or clear old values.
    const fields = { ...(pending?.fields || {}) };
    for (const [el, id] of touched) {
      const v = read(el);
      if (v === '' || (typeof v === 'string' && (!v.trim() || luhn(v)))) delete fields[id]; else fields[id] = v;
    }
    // A thumbs up only after the save is confirmed.
    return send({ type: 'saveDraft', key, draft: { url: location.href, title: document.title.slice(0, 150), fields } })
      .then(ok => { if (ok === true && Object.keys(fields).length) emit('saved'); });
  }

  function onEdit(e) {
    if (!e.isTrusted) return;
    let el = e.composedPath()[0];
    if (el?.isContentEditable) while (el.parentElement?.isContentEditable) el = el.parentElement;
    // Only real typing: "change" also fires when a click on Mochi leaves a text box,
    // and choosing a file may be the moment Mochi offers help.
    if (e.type === 'input' && el?.type !== 'file' && !drag) tuck();
    if (!eligible(el)) return;
    if (pageKey() !== key) { touched.clear(); pending = null; key = pageKey(); }
    if (!touched.has(el)) touched.set(el, idOf(el));
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(flush, 600);
  }

  function restore(draft) {
    const list = allFields();
    const byId = new Map(list.map(el => [idOf(el, list), el]));
    let done = 0;
    const left = [];
    for (const [id, v] of Object.entries(draft.fields)) {
      const el = byId.get(id);
      if (el) { write(el, v); touched.set(el, id); done++; } else left.push(String(v));
    }
    if (!left.length) pending = null;
    if (done) { dirty = true; flush(); }
    return { done, left };
  }

  async function checkDraft() {
    if (!draftsOn()) return;
    key = pageKey();
    const d = await send({ type: 'getDraft', key });
    if (!d?.fields || d.submitted) return;
    pending = d;
    const n = Object.keys(d.fields).length;
    // Mochi holds a note; the choices appear when it is clicked.
    emit('draft', d, finish => say(`I kept ${n} unfinished field${n > 1 ? 's' : ''} from ${new Date(d.updated).toLocaleString()}.`, [
      ['Restore', () => {
        finish();
        const r = restore(d);
        if (r.left.length) say(`Restored ${r.done}. ${r.left.length} field(s) are not on the page yet.`, [
          ['Try again', () => say(`Restored ${restore(d).done} field(s).`, [], 4000)],
          ['Copy text', () => navigator.clipboard.writeText(r.left.join('\n\n'))]]);
        else say(`Restored ${r.done} field(s). Please check them.`, [], 4000);
      }],
      ['Delete', () => { finish(); pending = null; touched.clear(); send({ type: 'remove', key }); hideBubble(); }],
      ['Later', hideBubble]]));
  }

  // ---------- autofill (only when asked, only visible empty fields) ----------
  const RULES = [
    ['email', /e.?mail/i, 'email'], ['phone', /phone|mobile|\btel\b/i, 'tel'],
    ['firstName', /first.?name|given.?name|\bfname\b/i, 'given-name'], ['lastName', /last.?name|sur.?name|family.?name|\blname\b/i, 'family-name'],
    ['company', /company|organi[sz]ation/i, 'organization'], ['website', /website|portfolio|home.?page/i, 'url'],
    ['postal', /post(al)?.?code|\bzip|pin.?code/i, 'postal-code'], ['city', /\bcity\b|\btown\b/i, 'address-level2'],
    ['state', /\bstate\b|province|region/i, 'address-level1'], ['country', /country/i, 'country-name'],
    ['address', /street|address(?!.*(line.?[23]))/i, 'street-address|address-line1'],
    ['fullName', /full.?name|your.?name|^\s*name\b/i, 'name']];
  const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 8 &&
    el.getBoundingClientRect().right > 0 && el.getBoundingClientRect().bottom + scrollY > 0;

  function autofill(profile) {
    const p = { ...profile, fullName: [profile.firstName, profile.lastName].filter(Boolean).join(' ') };
    let count = 0;
    for (const el of document.querySelectorAll('input,textarea,select')) {
      const pin = /pin.?code/i.test(hints(el)); // postal PIN code, not a secret PIN
      const plain = ['text', 'tel', 'number', ''].includes(el.getAttribute('type') || '');
      if ((!(pin && plain) && !eligible(el)) || el.type === 'checkbox' || el.type === 'radio' || el.disabled || el.readOnly || !visible(el)) continue;
      if (el.tagName !== 'SELECT' && el.value) continue;
      if (el.tagName === 'SELECT' && el.selectedIndex > 0) continue;
      const tokens = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/);
      const text = hints(el);
      const rule = RULES.find(r => r[2].split('|').some(a => tokens.includes(a))) || RULES.find(r => r[1].test(text));
      let v = rule && p[rule[0]];
      if (!v || /user.?name|nick/i.test(text)) continue;
      if (el.tagName === 'SELECT') {
        const o = [...el.options].find(o => [o.value, o.text].some(x => x.trim().toLowerCase() === v.toLowerCase()));
        if (!o) continue;
        v = o.value;
      }
      write(el, v);
      touched.set(el, idOf(el)); count++;
    }
    if (count) { dirty = true; flush(); }
    return count;
  }

  // ---------- put a fixed file into the page's upload box ----------
  const fileInputs = () => [...document.querySelectorAll('input[type=file]')].filter(i => !i.disabled);
  const inputName = (i, n) => (labelOf(i) || i.getAttribute('aria-label') || i.name || i.id || 'Upload box ' + (n + 1)).trim().slice(0, 60);
  async function attach({ index, name, mime, data }) {
    const input = fileInputs()[index];
    if (!input) return false;
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type: mime }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // ---------- the character ----------
  const host = document.createElement('mochi-buddy');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box;font:13px/1.45 system-ui,sans-serif}
    button{cursor:pointer}
    ${MochiPet.css}
    .pal{z-index:2147483646;border:0;padding:0;background:none;touch-action:none;transition:opacity .3s}
    .actor{z-index:2147483647;pointer-events:none}
    .tucked{opacity:.3;pointer-events:none}
    .grip{position:fixed;z-index:2147483646;height:2px;background:#7048e8;border-radius:2px;pointer-events:none}
    .card{position:fixed;z-index:2147483647;width:280px;max-width:calc(100vw - 16px);max-height:260px;overflow:auto;padding:11px 12px;background:#fff;color:#1f1a33;border:1.5px solid #9775fa;border-radius:14px;box-shadow:0 6px 24px #0003;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}
    .card b{font-weight:700}.card small{display:block;color:#6b6585;font-size:11px;margin-top:6px}
    .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .row button,.ask button{border:1px solid #9775fa;background:#f3f0ff;color:#3b2a75;border-radius:99px;padding:3px 10px}
    .ask{position:fixed;z-index:2147483647;display:flex;gap:4px;white-space:nowrap}.ask button{box-shadow:0 2px 8px #0003}
    [hidden]{display:none!important}
    @media print{*{display:none!important}}
  </style>
  <div class="card note" role="status" hidden></div><div class="grip" hidden></div>
  <div class="card tip" role="dialog" aria-label="Explanation" hidden></div><div class="ask" hidden><button class="go">Explain</button><button class="keep" title="Keep in backpack">Keep</button></div>`;
  const pal = MochiPet.make('button', 'pal'), hang = MochiPet.make('div', 'actor');
  pal.setAttribute('aria-label', 'Open Mochi'); hang.hidden = true;
  root.append(pal, hang);
  // One position for every tab, kept only until the browser closes.
  const share = spot => { try { chrome.storage.session.set({ spot }).catch(() => {}); } catch {} };
  const readSpot = async () => { try { return (await chrome.storage.session.get('spot')).spot; } catch { return null; } };
  const pet = MochiPet.life(pal, share, side => dropHook?.(side)), actor = MochiPet.actor(hang);
  const $ = s => root.querySelector(s);
  const note = $('.note'), tip = $('.tip'), grip = $('.grip'), ask = $('.ask');

  const el = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; return n; };
  const buttons = list => {
    const row = el('div'); row.className = 'row';
    for (const [label, fn] of list) { const b = el('button', label); b.onclick = e => e.isTrusted && fn(); row.append(b); }
    return row;
  };
  let noteTimer, tuckTimer;
  function hideBubble() { if (!note.hidden) { note.hidden = true; pet.resume(); } }
  function say(text, actions = [], ms) {
    clearTimeout(noteTimer);
    note.replaceChildren(el('div', text), buttons(actions.length ? actions : [['OK', hideBubble]]));
    note.hidden = false;
    pet.pause();
    const r = pal.getBoundingClientRect();
    note.style.left = Math.max(8, Math.min(innerWidth - 288, r.right - 280)) + 'px';
    note.style.top = Math.max(8, r.top - note.offsetHeight - 6) + 'px';
    if (ms) noteTimer = setTimeout(hideBubble, ms);
  }
  // Get out of the way while the user types.
  function tuck() {
    pal.classList.add('tucked');
    pet.quiet();
    clearTimeout(tuckTimer);
    tuckTimer = setTimeout(() => pal.classList.remove('tucked'), 1500);
  }

  let moved = false;
  pal.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, px: pet.x, py: pet.y }; moved = false; pet.pause(); pal.setPointerCapture(e.pointerId); });
  pal.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true; hideBubble();
    pet.drag(drag.px + dx, drag.py + dy);
  });
  const release = () => { if (!drag) return; drag = null; if (moved) pet.drop(); else pet.resume(); };
  pal.addEventListener('pointerup', release);
  pal.addEventListener('pointercancel', release);
  // Notice the cursor, at most ten times a second.
  let seen = 0;
  document.addEventListener('pointermove', e => {
    if (performance.now() - seen < 100) return;
    seen = performance.now();
    if (!tip.hidden) actor.near(e.clientX, e.clientY);
    else if (!drag && !pal.hidden && note.hidden) pet.near(e.clientX, e.clientY);
  }, { passive: true });
  // Cursor leaving through the top is heading for the tabs or address bar.
  document.addEventListener('mouseout', e => {
    if (!e.relatedTarget && e.clientY <= 40 && cfg && !drag && !pal.hidden && note.hidden) pet.toTop(e.clientX);
  }, { passive: true });
  addEventListener('resize', () => { pet.resize(); if (!tip.hidden) closeTip(); }, { passive: true });
  pal.addEventListener('click', e => { if (e.isTrusted && !moved && !clickHook?.()) send({ type: 'openPanel' }); });

  // ---------- explain: Mochi snaps to the selected word ----------
  let run = 0, anchor = null;
  function closeTip() {
    run++; anchor = null;
    if (tip.hidden) return;
    tip.hidden = grip.hidden = true; actor.leave();
    applyLook();
  }
  function selected() {
    const s = getSelection(), text = s?.toString().trim();
    if (!text || !s.rangeCount) return null;
    const range = s.getRangeAt(0).cloneRange(), rects = range.getClientRects();
    return rects.length ? { text, range, rect: rects[rects.length - 1] } : null;
  }
  const lastRect = range => { const r = range.getClientRects(); return r[r.length - 1]; };
  function place(rect) {
    Object.assign(grip.style, { left: rect.left + 'px', top: rect.bottom + 'px', width: Math.min(rect.width, innerWidth) + 'px' });
    tip.style.left = Math.max(8, Math.min(innerWidth - 288, rect.left - 20)) + 'px';
    // Leave room around the word for the character.
    const below = rect.bottom + 54, above = rect.top - tip.offsetHeight - 46;
    tip.style.top = Math.max(8, below + tip.offsetHeight > innerHeight - 8 && above > 8 ? above : Math.min(below, innerHeight - tip.offsetHeight - 8)) + 'px';
  }
  function show(rect, title, body, source, actions) {
    const parts = [el('b', title), el('div', body)];
    parts.push(el('small', source || ''), buttons([...actions, ['Close', closeTip]]));
    const first = tip.hidden;
    tip.replaceChildren(...parts);
    tip.hidden = grip.hidden = false;
    const now = (anchor && lastRect(anchor)) || rect;
    place(now);
    if (first) {
      note.hidden = true; pet.pause();
      actor.arrive(now, pet.x, pet.y);
      pal.hidden = true;
    }
  }

  // ---------- translation: load once, reuse, stream ----------
  const target = () => cfg.language || navigator.language.split('-')[0] || 'en';
  // Scripts that point to one likely language need no detector.
  const SCRIPTS = [[/[஀-௿]/, 'ta'], [/[ఀ-౿]/, 'te'], [/[ಀ-೿]/, 'kn'], [/[฀-๿]/, 'th'], [/[가-힯]/, 'ko'], [/[぀-ヿ]/, 'ja'], [/[Ͱ-Ͽ]{3}/, 'el']];
  let detector = null, freeTimer = 0;
  const translators = new Map(), done = new Map();
  function release_models() {
    for (const p of [...translators.values(), detector]) p?.then(m => m.destroy?.(), () => {});
    translators.clear(); detector = null;
  }
  // Keep models ready for a while, then free the memory.
  const keepWarm = () => { clearTimeout(freeTimer); freeTimer = setTimeout(release_models, 18e4); };
  addEventListener('pagehide', release_models);
  const getDetector = () => detector || (detector = LanguageDetector.create().catch(e => { detector = null; throw e; }));
  function getTranslator(source, to, progress) {
    const pair = source + '>' + to;
    if (!translators.has(pair)) {
      if (translators.size >= 2) {
        const [old, p] = translators.entries().next().value;
        translators.delete(old); p.then(m => m.destroy?.(), () => {});
      }
      const p = Translator.create({ sourceLanguage: source, targetLanguage: to,
        monitor: m => m.addEventListener('downloadprogress', e => progress(Math.round(e.loaded * 100))) });
      p.catch(() => translators.delete(pair));
      translators.set(pair, p);
    }
    return translators.get(pair);
  }
  async function detect(text) {
    const hit = SCRIPTS.find(s => s[0].test(text));
    if (hit) return hit[1];
    if (!('LanguageDetector' in self)) return null;
    const best = (await (await getDetector()).detect(text.slice(0, 500)))[0];
    return best?.detectedLanguage === 'und' ? null : best?.detectedLanguage;
  }
  // Is a short phrase clearly foreign? Never starts a download or waits long.
  async function looksForeign(text) {
    if (text.split(/\s+/).length < 3 || !('LanguageDetector' in self) || !('Translator' in self)) return false;
    const check = async () => {
      if (!detector && (await LanguageDetector.availability()) !== 'available') return false;
      const best = (await (await getDetector()).detect(text))[0];
      keepWarm();
      return !!best && best.detectedLanguage !== 'und' && (best.confidence ?? 1) >= 0.7 && best.detectedLanguage.split('-')[0] !== target();
    };
    return Promise.race([check(), new Promise(r => setTimeout(r, 700, false))]).catch(() => false);
  }
  // Load the detector early, only if it needs no download.
  function warmUp() {
    if ('LanguageDetector' in self && !detector) LanguageDetector.availability().then(a => { if (a === 'available') { getDetector().catch(() => {}); keepWarm(); } }, () => {});
  }

  const googleSearch = text => ['Search Google', () => window.open('https://www.google.com/search?q=' + encodeURIComponent(text.slice(0, 200)), '_blank', 'noopener')];
  const googleTranslate = text => ['Google Translate', () => window.open(`https://translate.google.com/?sl=auto&tl=${encodeURIComponent(target())}&text=${encodeURIComponent(text.slice(0, 1500))}&op=translate`, '_blank', 'noopener')];

  async function doTranslate(text, rect) {
    const my = ++run, to = target(), extra = [googleTranslate(text), googleSearch(text)];
    const view = (title, body, source = '', actions = extra) => { if (my === run) show(rect, title, body, source, actions); };
    const cached = done.get(to + '|' + text);
    if (cached) return view(...cached);
    if (!('Translator' in self)) return view('Translation', 'Built-in translation is not available in this browser.');
    view('Translation', 'Translating…');
    try {
      const source = await detect(text);
      if (my !== run) return;
      if (!source) return view('Translation', 'I could not tell which language this is.');
      if (source.split('-')[0] === to) return view('Already readable', `This looks like your translation language (${to}). You can change it in Mochi's settings.`);
      const translator = await getTranslator(source, to, pc => view('Getting the language pack', `${pc}% downloaded. This happens once.`));
      keepWarm();
      const input = text.slice(0, 3000), title = `Translation (${source} to ${to})`;
      let out = '';
      if (translator.translateStreaming) {
        let painted = 0;
        for await (const chunk of translator.translateStreaming(input)) {
          if (my !== run) return;
          out += chunk;
          if (performance.now() - painted > 80) { painted = performance.now(); view(title, out, 'Translating on your device…'); }
        }
      } else out = await translator.translate(input);
      const result = [title, out, 'Translated on your device'];
      if (done.size >= 30) done.delete(done.keys().next().value);
      done.set(to + '|' + text, result);
      view(...result);
    } catch {
      // A first download needs a fresh click.
      view('Translation', 'I could not translate yet. A first language pack may need one more click.', '', [['Try again', () => doTranslate(text, rect)], ...extra]);
    }
  }

  async function explain(given) {
    const sel = given || selected();
    ask.hidden = true;
    if (!sel) return say('Select a word or sentence first, then ask me.', [], 4000);
    closeTip();
    anchor = sel.range;
    const my = ++run, { text, rect } = sel;
    const translate = ['Translate', () => doTranslate(text, rect)];
    // Sentences and other scripts go straight to translation.
    if (text.split(/\s+/).length > 6 || text.length > 80 || /[^\u0000-ɏ -⁯]/.test(text)) return doTranslate(text, rect);
    show(rect, text, 'Looking it up…', '', [googleSearch(text)]);
    const foreign = await looksForeign(text);
    if (my !== run) return;
    if (foreign) return doTranslate(text, rect);
    const r = await send({ type: 'lookup', term: text });
    if (my !== run) return;
    const actions = [translate, googleSearch(text)];
    if (r?.url?.startsWith('https://')) actions.unshift(['Source', () => window.open(r.url, '_blank', 'noopener')]);
    show(rect, r?.title || text, r?.text || r?.error || 'Lookup failed.', r?.source, actions);
  }

  let askSel = 0;
  document.addEventListener('mouseup', e => {
    if (e.composedPath().includes(host) || !cfg?.buddy) return;
    clearTimeout(askSel);
    askSel = setTimeout(() => {
      const s = selected(), a = document.activeElement;
      if (!s || s.text.length > 600 || a?.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a?.tagName)) return (ask.hidden = true);
      ask.style.left = Math.max(4, Math.min(innerWidth - 140, s.rect.right + 4)) + 'px';
      ask.style.top = Math.max(4, Math.min(innerHeight - 30, s.rect.bottom + 4)) + 'px';
      ask.hidden = false;
      warmUp();
    }, 120);
  }, true);
  ask.addEventListener('mousedown', e => e.preventDefault());
  $('.go').addEventListener('click', e => e.isTrusted && explain());
  $('.keep').addEventListener('click', e => {
    if (!e.isTrusted) return;
    const s = selected();
    ask.hidden = true;
    if (s) keepHook?.(s.text);
  });
  document.addEventListener('keydown', e => e.key === 'Escape' && (closeTip(), hideBubble(), (ask.hidden = true)), true);
  let framed = 0;
  addEventListener('scroll', e => {
    if (e.target === host) return;
    ask.hidden = true;
    if (!pal.hidden) pet.scrolled();
    if (tip.hidden || framed) return;
    // Mochi and the card follow the word until it leaves the screen.
    framed = requestAnimationFrame(() => {
      framed = 0;
      const r = anchor && lastRect(anchor);
      if (!r || r.bottom < 0 || r.top > innerHeight) return closeTip();
      place(r); actor.follow(r);
    });
  }, { passive: true, capture: true });

  // ---------- wiring ----------
  function applyLook() {
    const on = cfg.buddy && !cfg.offSites.includes(location.hostname);
    pal.hidden = !on || !tip.hidden;
    if (pal.hidden) pet.pause(); else pet.setMode(cfg.lively || 'playful', cfg.settleSecs);
  }
  document.addEventListener('fullscreenchange', () => (host.style.display = document.fullscreenElement ? 'none' : ''));
  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
  addEventListener('pagehide', () => timer && flush());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (timer) flush(); pet.pause(); }
    else if (cfg && !pal.hidden && note.hidden) readSpot().then(s => { pet.adopt(s); pet.resume(); });
  });
  addEventListener('beforeunload', e => { if (cfg?.warnClose && dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('submit', e => {
    if (![...touched.keys()].some(f => e.target.contains(f))) return;
    flush(); dirty = false; touched.clear(); pending = null;
    emit('draftGone');
    send({ type: 'submitted', key });
  }, true);

  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (m.type === 'explain') explain();
    else if (m.type === 'autofill') reply(autofill(m.profile));
    else if (m.type === 'status') {
      // Answer after any pending typing is stored.
      Promise.resolve(flush()).then(() => reply({ key: pageKey(), scrollY, dirty: dirty || fileInputs().some(i => i.files.length) }));
      return true;
    } else if (m.type === 'fileInputs') reply(fileInputs().map((i, n) => ({ name: inputName(i, n), accept: i.accept })));
    else if (m.type === 'attach') { attach(m).then(reply); return true; }
    else if (m.type === 'scrollTo') scrollTo(0, m.y);
  });
  // Background tabs move at once, so nothing jumps when they are opened.
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'session' && c.spot && !drag) pet.adopt(c.spot.newValue);
  });
  chrome.storage.onChanged.addListener(async c => { if (c.settings) { cfg = await send({ type: 'settings' }); applyLook(); } });

  send({ type: 'settings' }).then(async s => {
    if (!s) return;
    // Learn the shared position before appearing.
    const spot = await readSpot();
    cfg = s;
    document.documentElement.append(host);
    applyLook();
    pet.adopt(spot);
    started(!!spot);
    ready.then(() => setTimeout(checkDraft, 0));
  });

  // The page changed its address without reloading.
  function pageChanged() {
    if (pageKey() === key) return false;
    if (timer) flush();
    touched.clear(); pending = null; key = pageKey();
    closeTip();
    setTimeout(checkDraft, 800);
    return true;
  }

  window.MochiPage = {
    pet, pal, send, say, hideBubble, selected, ready, pageChanged,
    settings: () => cfg,
    on: (name, fn) => (hooks[name] = fn),
    onClick: fn => (clickHook = fn),
    onKeep: fn => (keepHook = fn),
    onDropped: fn => (dropHook = fn),
    // Text dropped on Mochi: use the selection it came from, or Mochi's own place.
    explainText(text, sel) {
      const r = pal.getBoundingClientRect();
      explain(sel && sel.text === text ? sel : { text: text.slice(0, 600), rect: r, range: null });
    },
  };
})();
