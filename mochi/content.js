// Mochi on the page: character, draft recovery, form filling, word explanations.
(() => {
  if (window.top !== window || window.__mochi) return;
  window.__mochi = true;

  const send = m => { try { return chrome.runtime.sendMessage(m).catch(() => null); } catch { return Promise.resolve(null); } };
  const pageKey = () => 'd:' + location.origin + location.pathname + location.search + (location.hash.startsWith('#/') ? location.hash : '');
  let cfg, key = pageKey(), pending = null, timer = 0, dirty = false;
  const touched = new Map(); // element -> field id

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
    send({ type: 'saveDraft', key, draft: { url: location.href, title: document.title.slice(0, 150), fields } });
  }

  function onEdit(e) {
    if (!e.isTrusted) return;
    let el = e.composedPath()[0];
    if (el?.isContentEditable) while (el.parentElement?.isContentEditable) el = el.parentElement;
    tuck();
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
    say(`I kept ${n} unfinished field${n > 1 ? 's' : ''} from ${new Date(d.updated).toLocaleString()}.`, [
      ['Restore', () => {
        const r = restore(d);
        if (r.left.length) say(`Restored ${r.done}. ${r.left.length} field(s) are not on the page yet.`, [
          ['Try again', () => say(`Restored ${restore(d).done} field(s).`, [], 4000)],
          ['Copy text', () => navigator.clipboard.writeText(r.left.join('\n\n'))]]);
        else say(`Restored ${r.done} field(s). Please check them.`, [], 4000);
      }],
      ['Delete', () => { pending = null; touched.clear(); send({ type: 'remove', key }); hideBubble(); }],
      ['Later', hideBubble]]);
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
  // An original round sprout creature drawn with a few SVG shapes.
  const art = `<svg viewBox="0 0 64 64" aria-hidden="true">
    <g class="sprout"><path d="M32 17V9" stroke="#2b8a3e" stroke-width="3" fill="none"/><path d="M32 10C25 2 18 6 19 9c4 5 10 4 13 1Z" fill="#69db7c"/><path d="M32 10c5-7 13-5 12-2-3 5-9 5-12 2Z" fill="#40c057"/></g>
    <g class="arms" stroke="#7048e8" stroke-width="5" stroke-linecap="round" fill="none"><path class="down" d="M13 40q-7 3-6 9M51 40q7 3 6 9"/><path class="up" d="M15 32Q5 20 17 3M49 32Q59 20 47 3"/></g>
    <circle cx="32" cy="38" r="21" fill="#9775fa" stroke="#7048e8" stroke-width="2"/>
    <g class="eyes" fill="#231942"><circle cx="24" cy="35" r="3.6"/><circle cx="40" cy="35" r="3.6"/></g>
    <g fill="#fff"><circle cx="25.3" cy="33.7" r="1.2"/><circle cx="41.3" cy="33.7" r="1.2"/></g>
    <path d="M28 43q4 4 8 0" stroke="#231942" stroke-width="2" fill="none" stroke-linecap="round"/>
    <g fill="#faa2c1" opacity=".8"><circle cx="19" cy="42" r="3"/><circle cx="45" cy="42" r="3"/></g>
    <path d="M24 57v5M40 57v5" stroke="#7048e8" stroke-width="6" stroke-linecap="round"/></svg>`;
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box;font:13px/1.45 system-ui,sans-serif}
    button{cursor:pointer}
    .pal{position:fixed;z-index:2147483646;right:14px;bottom:14px;width:46px;height:46px;border:0;padding:0;background:none;touch-action:none;transition:opacity .3s,scale .3s}
    .pal svg{width:100%;height:100%;overflow:visible;animation:breathe 4s ease-in-out infinite}
    .eyes{transform-origin:32px 35px;animation:blink 6s infinite}
    .sprout{transform-origin:32px 17px;animation:sway 5s ease-in-out infinite}
    .up{display:none}
    .tucked{opacity:.25;scale:.65;pointer-events:none}
    .hang{position:fixed;z-index:2147483647;width:34px;height:34px;pointer-events:none;transform-origin:50% 3px;animation:drop .35s ease-out,swing 2.4s .35s ease-in-out infinite}
    .hang svg{width:100%;height:100%;overflow:visible}.hang .up{display:inline}.hang .down{display:none}
    .grip{position:fixed;z-index:2147483646;height:2px;background:#7048e8;border-radius:2px;pointer-events:none}
    .card{position:fixed;z-index:2147483647;width:280px;max-width:calc(100vw - 16px);max-height:260px;overflow:auto;padding:11px 12px;background:#fff;color:#1f1a33;border:1.5px solid #9775fa;border-radius:14px;box-shadow:0 6px 24px #0003;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}
    .card b{font-weight:700}.card small{display:block;color:#6b6585;font-size:11px;margin-top:6px}
    .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .row button,.ask{border:1px solid #9775fa;background:#f3f0ff;color:#3b2a75;border-radius:99px;padding:3px 10px}
    .ask{position:fixed;z-index:2147483647;box-shadow:0 2px 8px #0003}
    [hidden]{display:none!important}
    @keyframes breathe{50%{transform:translateY(-2px)}}
    @keyframes blink{0%,95%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
    @keyframes sway{50%{transform:rotate(9deg)}}
    @keyframes swing{0%,100%{rotate:-7deg}50%{rotate:7deg}}
    @keyframes drop{from{translate:0 -24px;opacity:0}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    @media print{*{display:none!important}}
  </style>
  <button class="pal" title="Mochi (drag to move)" aria-label="Open Mochi">${art}</button>
  <div class="card note" role="status" hidden></div><div class="grip" hidden></div><div class="hang" hidden>${art}</div>
  <div class="card tip" role="dialog" aria-label="Explanation" hidden></div><button class="ask" hidden>Explain</button>`;
  const $ = s => root.querySelector(s);
  const pal = $('.pal'), note = $('.note'), tip = $('.tip'), hang = $('.hang'), grip = $('.grip'), ask = $('.ask');

  const el = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; return n; };
  const buttons = list => {
    const row = el('div'); row.className = 'row';
    for (const [label, fn] of list) { const b = el('button', label); b.onclick = e => e.isTrusted && fn(); row.append(b); }
    return row;
  };
  let noteTimer, tuckTimer;
  function hideBubble() { note.hidden = true; }
  function say(text, actions = [], ms) {
    clearTimeout(noteTimer);
    note.replaceChildren(el('div', text), buttons(actions.length ? actions : [['OK', hideBubble]]));
    note.hidden = false;
    const r = pal.getBoundingClientRect();
    note.style.left = Math.max(8, Math.min(innerWidth - 288, r.right - 280)) + 'px';
    note.style.top = Math.max(8, r.top - note.offsetHeight - 6) + 'px';
    if (ms) noteTimer = setTimeout(hideBubble, ms);
  }
  // Get out of the way while the user types.
  function tuck() {
    pal.classList.add('tucked');
    clearTimeout(tuckTimer);
    tuckTimer = setTimeout(() => pal.classList.remove('tucked'), 1500);
  }

  let drag = null, moved = false;
  pal.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, r: pal.getBoundingClientRect() }; moved = false; pal.setPointerCapture(e.pointerId); });
  pal.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true; hideBubble();
    pal.style.left = Math.max(0, Math.min(innerWidth - 46, drag.r.left + dx)) + 'px';
    pal.style.top = Math.max(0, Math.min(innerHeight - 46, drag.r.top + dy)) + 'px';
    pal.style.right = pal.style.bottom = 'auto';
  });
  pal.addEventListener('pointerup', () => (drag = null));
  pal.addEventListener('click', e => { if (e.isTrusted && !moved) send({ type: 'openPanel' }); });

  // ---------- explain: Mochi hangs from the selected word ----------
  let run = 0;
  function closeTip() { run++; tip.hidden = hang.hidden = grip.hidden = true; if (cfg?.buddy) pal.hidden = false; }
  function selected() {
    const s = getSelection(), text = s?.toString().trim();
    if (!text || !s.rangeCount) return null;
    const rects = s.getRangeAt(0).getClientRects();
    return rects.length ? { text, rect: rects[rects.length - 1] } : null;
  }
  function place(rect) {
    const w = Math.min(rect.width, innerWidth);
    Object.assign(grip.style, { left: rect.left + 'px', top: rect.bottom + 'px', width: w + 'px' });
    const x = Math.max(0, Math.min(innerWidth - 34, rect.left + w / 2 - 17));
    Object.assign(hang.style, { left: x + 'px', top: rect.bottom - 1 + 'px' });
    tip.style.left = Math.max(8, Math.min(innerWidth - 288, x - 30)) + 'px';
    const below = rect.bottom + 38;
    tip.style.top = (below + tip.offsetHeight > innerHeight - 8 && rect.top > tip.offsetHeight + 12 ? rect.top - tip.offsetHeight - 8 : Math.min(below, innerHeight - tip.offsetHeight - 8)) + 'px';
  }
  function show(rect, title, body, source, actions) {
    const parts = [el('b', title), el('div', body)];
    if (source) parts.push(el('small', source));
    parts.push(buttons([...actions, ['Close', closeTip]]));
    tip.replaceChildren(...parts);
    tip.hidden = hang.hidden = grip.hidden = false;
    pal.hidden = true;
    place(rect);
  }

  async function explain() {
    const sel = selected();
    ask.hidden = true;
    if (!sel) return say('Select a word or sentence first, then ask me.', [], 4000);
    hideBubble();
    const my = ++run, { text, rect } = sel;
    const google = ['Search Google', () => window.open('https://www.google.com/search?q=' + encodeURIComponent(text.slice(0, 200)), '_blank', 'noopener')];
    const translate = ['Translate', () => doTranslate(text, rect)];
    const words = text.split(/\s+/).length;
    if (words > 6 || text.length > 80 || /[^\u0000-ɏ -⁯]/.test(text))
      return show(rect, 'Sentence or another language', 'I can translate this on your device, if your browser supports it.', '', [translate, google]);
    show(rect, text, 'Looking it up…', '', [google]);
    const r = await send({ type: 'lookup', term: text });
    if (my !== run) return;
    const actions = [translate, google];
    if (r?.url?.startsWith('https://')) actions.unshift(['Source', () => window.open(r.url, '_blank', 'noopener')]);
    show(rect, r?.title || text, r?.text || r?.error || 'Lookup failed.', r?.source, actions);
  }

  async function doTranslate(text, rect, from) {
    const my = ++run;
    const to = cfg.language || navigator.language.split('-')[0] || 'en';
    const web = ['Google Translate', () => window.open(`https://translate.google.com/?sl=auto&tl=${encodeURIComponent(to)}&text=${encodeURIComponent(text.slice(0, 1500))}&op=translate`, '_blank', 'noopener')];
    const fail = why => my === run && show(rect, 'Translation', why, '', [web]);
    if (!('Translator' in self)) return fail('Built-in translation is not available in this browser.');
    show(rect, 'Translation', 'Working… the first use may download a language pack.', '', [web]);
    try {
      let source = from;
      if (!source) {
        if (!('LanguageDetector' in self)) return fail('I cannot detect the language in this browser.');
        const det = await LanguageDetector.create();
        source = (await det.detect(text))[0]?.detectedLanguage;
        det.destroy?.();
      }
      if (!source || source === 'und') return fail('I could not tell which language this is.');
      if (source === to) return fail(`This already looks like your language (${to}).`);
      const t = await Translator.create({ sourceLanguage: source, targetLanguage: to });
      const out = await t.translate(text.slice(0, 3000));
      t.destroy?.();
      if (my === run) show(rect, `Translation (${source} to ${to})`, out, 'Translated on your device', [web]);
    } catch (e) {
      // A first download needs a fresh click.
      if (my === run) show(rect, 'Translation', 'I could not translate yet. A language pack may need one more click.', '', [['Try again', () => doTranslate(text, rect, from)], web]);
    }
  }

  let askSel = 0;
  document.addEventListener('mouseup', e => {
    if (e.composedPath().includes(host) || !cfg?.buddy) return;
    clearTimeout(askSel);
    askSel = setTimeout(() => {
      const s = selected(), a = document.activeElement;
      if (!s || s.text.length > 600 || a?.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a?.tagName)) return (ask.hidden = true);
      ask.style.left = Math.max(4, Math.min(innerWidth - 80, s.rect.right + 4)) + 'px';
      ask.style.top = Math.max(4, Math.min(innerHeight - 30, s.rect.bottom + 4)) + 'px';
      ask.hidden = false;
    }, 120);
  }, true);
  ask.addEventListener('mousedown', e => e.preventDefault());
  ask.addEventListener('click', e => e.isTrusted && explain());
  document.addEventListener('keydown', e => e.key === 'Escape' && (closeTip(), hideBubble(), (ask.hidden = true)), true);
  addEventListener('scroll', e => { if (e.target === host) return; ask.hidden = true; if (!tip.hidden) closeTip(); }, { passive: true, capture: true });

  // ---------- wiring ----------
  function applyLook() {
    const on = cfg.buddy && !cfg.offSites.includes(location.hostname);
    pal.hidden = !on;
  }
  document.addEventListener('fullscreenchange', () => (host.style.display = document.fullscreenElement ? 'none' : ''));
  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
  addEventListener('pagehide', () => timer && flush());
  document.addEventListener('visibilitychange', () => document.hidden && timer && flush());
  addEventListener('beforeunload', e => { if (cfg?.warnClose && dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('submit', e => {
    if (![...touched.keys()].some(f => e.target.contains(f))) return;
    flush(); dirty = false; touched.clear(); pending = null;
    send({ type: 'submitted', key });
  }, true);

  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (m.type === 'explain') explain();
    else if (m.type === 'autofill') reply(autofill(m.profile));
    else if (m.type === 'status') {
      flush();
      reply({ key: pageKey(), scrollY, dirty: dirty || fileInputs().some(i => i.files.length) });
    } else if (m.type === 'fileInputs') reply(fileInputs().map((i, n) => ({ name: inputName(i, n), accept: i.accept })));
    else if (m.type === 'attach') { attach(m).then(reply); return true; }
    else if (m.type === 'scrollTo') scrollTo(0, m.y);
  });
  chrome.storage.onChanged.addListener(async c => { if (c.settings) { cfg = await send({ type: 'settings' }); applyLook(); } });

  send({ type: 'settings' }).then(s => {
    if (!s) return;
    cfg = s;
    document.documentElement.append(host);
    applyLook();
    checkDraft();
  });
})();
