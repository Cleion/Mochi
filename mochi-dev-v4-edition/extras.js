// Gestures that mean something, upload help, drag-and-drop, backpack and local habits.
(() => {
  const M = window.MochiPage;
  if (!M) return;
  const { pet, pal, send, say, hideBubble } = M;
  const host = location.hostname;
  const RANK = { upload: 3, draft: 2, welcome: 2, memory: 1 };
  const PROP = { upload: 'tool', draft: 'note', memory: 'tired' };
  let offer = null, waiting = null, pack = null, offerTimer = 0, flashTimer = 0, lastSaved = 0, savedTimer = 0, habits = null;
  const shown = () => !pal.hidden && !document.hidden;

  // ---------- what is in Mochi's hands ----------
  function refresh() {
    clearTimeout(flashTimer);
    if (offer) { pet.hold(PROP[offer.kind], true); pal.setAttribute('aria-label', offer.label); }
    else { pet.hold(pack ? 'pack' : '', false); pal.setAttribute('aria-label', pack ? `Mochi has your backpack: ${pack.name}` : 'Open Mochi'); }
  }
  function flash(prop) {
    if (!shown() || offer) return;
    clearTimeout(flashTimer);
    pet.hold(prop, false);
    flashTimer = setTimeout(refresh, 2200);
  }
  function end() {
    clearTimeout(offerTimer);
    const was = offer;
    offer = null;
    // Pick the unfinished-work note back up after helping with something else.
    if (waiting && was?.kind !== 'draft') { offer = waiting; waiting = null; }
    refresh();
  }

  // Suggestions that are ignored come back less often.
  async function allowed(kind) {
    habits = await send({ type: 'learned' }) || habits;
    if (!habits) return false;
    const k = kind === 'memory' ? 'memory' : kind + '@' + host;
    if ((habits.offers[k]?.until || 0) > Date.now()) return false;
    // Dismissed three times here: stay quiet on this site until reset.
    return kind === 'memory' || (habits.sites[host] || 0) < 3;
  }
  const answer = (kind, event) => send({ type: 'learn', event, kind, host });
  function make(next) {
    if (offer && RANK[offer.kind] > RANK[next.kind]) return false;
    clearTimeout(offerTimer);
    if (offer?.kind === 'draft' && next.kind !== 'draft') waiting = offer;
    offer = next; refresh();
    if (next.ttl) offerTimer = setTimeout(() => {
      if (offer !== next) return;
      // A hidden tab was never ignored: the user did not see it.
      if (!document.hidden && !next.opened) next.ignored?.();
      end();
    }, next.ttl);
    return true;
  }

  // A click opens whatever Mochi is holding; otherwise it opens the panel.
  M.onClick(() => {
    if (offer) { offer.opened = true; offer.open(); return true; }
    if (pack) { showPack(pack); return true; }
    return false;
  });

  // ---------- saved: thumbs up ----------
  M.on('saved', () => {
    clearTimeout(savedTimer);
    // After a pause in typing, and not more than once a minute.
    savedTimer = setTimeout(() => { if (Date.now() - lastSaved > 60000 && shown() && !offer) { lastSaved = Date.now(); flash('thumb'); } }, 2000);
  });

  // ---------- unfinished work: a folded note ----------
  M.on('draft', (draft, showRestore) => {
    if (pal.hidden) return;
    make({ kind: 'draft', label: 'Mochi kept unfinished typing. Activate to see it.', open: () => showRestore(() => end()) });
  });
  M.on('draftGone', () => { waiting = null; if (offer?.kind === 'draft') end(); });

  // ---------- low memory: looks tired ----------
  async function lowMemory() {
    if (!shown() || offer || !(await allowed('memory'))) return;
    const dismiss = () => { answer('memory', 'ignored'); end(); hideBubble(); };
    make({ kind: 'memory', ttl: 60000, label: 'Your computer is low on memory. Activate for help.', ignored: () => answer('memory', 'ignored'),
      open: () => say('Your computer is low on free memory. I can put tabs unused for 10 minutes to sleep. They reload when you return.', [
        ['Sleep idle tabs', async () => {
          answer('memory', 'accepted'); end(); hideBubble();
          const r = await send({ type: 'sleepIdle' });
          if (r?.count) flash('thumb'); else say('No idle tab was safe to sleep.', [], 5000);
        }], ['Not now', dismiss]]) });
  }

  // ---------- uploads: bring the shrinking tool ----------
  const unit = u => u.toLowerCase() === 'mb' ? 1024 * 1024 : 1024;
  function hintText(input) {
    const parts = [...(input.labels || [])].map(l => l.textContent);
    parts.push(input.title, input.getAttribute('aria-label'));
    for (const id of (input.getAttribute('aria-describedby') || '').split(/\s+/)) parts.push(id && document.getElementById(id)?.textContent);
    // Nearby text counts only while it belongs to this one upload box.
    for (let n = input.parentElement, i = 0; n && i < 2 && n !== document.body; n = n.parentElement, i++) {
      if (n.querySelectorAll('input[type=file]').length > 1 || n.textContent.length > 300) break;
      parts.push(n.textContent);
    }
    return parts.filter(Boolean).join(' . ').replace(/\s+/g, ' ');
  }
  function sizeLimit(text) {
    const range = text.match(/between\s*(\d+(?:\.\d+)?)\s*(kb|mb)?\s*(?:and|to|-|–)\s*(\d+(?:\.\d+)?)\s*(kb|mb)/i);
    if (range) return { min: range[1] * unit(range[2] || range[4]), max: range[3] * unit(range[4]) };
    const m = text.match(/(?:max(?:imum)?|under|less than|below|up ?to|not (?:exceed|more than|be larger than)|no (?:more|larger) than|limit|within|<=?|≤)[^\d]{0,30}?(\d+(?:\.\d+)?)\s*(kb|mb)/i)
      || text.match(/(\d+(?:\.\d+)?)\s*(kb|mb)\s*(?:max|or (?:less|smaller)|limit)/i);
    return m ? { min: 0, max: m[1] * unit(m[2]) } : null;
  }
  function accepts(accept, type, name) {
    const list = (accept || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const ext = '.' + name.split('.').pop().toLowerCase();
    return !list.length || list.some(a => a === type || a === ext || (a.endsWith('/*') && type.startsWith(a.slice(0, -1))));
  }
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
  const targetType = (accept, from) => [from, 'image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    .find(t => EXT[t] && accepts(accept, t, 'x.' + EXT[t]));
  const size = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const renamed = (name, type) => name.replace(/\.[^.]+$/, '') + '-fixed.' + EXT[type];

  function put(input, blob, name) {
    const dt = new DataTransfer();
    dt.items.add(new File([blob], name, { type: blob.type }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function checkUpload(input) {
    if (offer?.kind === 'upload') { end(); hideBubble(); }
    const file = input.files?.length === 1 ? input.files[0] : null;
    if (!file || !file.type.startsWith('image/') || !shown()) return;
    const limit = sizeLimit(hintText(input)), tooBig = !!limit && file.size > limit.max;
    const wrongType = !accepts(input.accept, file.type, file.name), type = targetType(input.accept, file.type);
    if ((!tooBig && !wrongType) || !type || !(await allowed('upload')) || input.files[0] !== file) return;
    const still = () => input.isConnected && input.files[0] === file;
    const dismiss = () => { answer('upload', 'ignored'); end(); hideBubble(); };
    const why = tooBig ? `This image is ${size(file.size)}. The text here suggests a limit of ${size(limit.max)}.` : 'This upload box does not list this image format.';
    const shrink = async () => {
      say('Working…', [['Cancel', dismiss]]);
      const mine = offer;
      try {
        const r = await fixImage(file, type, limit ? limit.max : 8e6, 4000);
        if (offer !== mine || !still()) return;
        const low = limit && r.blob.size < limit.min ? ` It is below the ${size(limit.min)} minimum, so check the rules.` : '';
        say(`New file: ${size(r.blob.size)}, ${r.width} x ${r.height} px, ${EXT[type].toUpperCase()}. Check the site's rules.${low}`, [
          ['Use it', () => {
            if (!still()) return say('The chosen file changed, so I left it alone.', [], 5000);
            put(input, r.blob, renamed(file.name, type)); answer('upload', 'accepted'); end(); hideBubble(); flash('thumb');
          }], ['Keep original', () => { end(); hideBubble(); }]]);
      } catch (e) { say(e.message); }
    };
    if (make({ kind: 'upload', ttl: 45000, label: 'Mochi can fix this upload. Activate to see how.', ignored: () => answer('upload', 'ignored'),
      open: () => { clearTimeout(offerTimer); say(why, [['Fix it', shrink], ['Not now', dismiss]]); } })) {
      const r = input.getBoundingClientRect();
      if (r.width && r.bottom > 0 && r.top < innerHeight) pet.visit(r);
    }
  }
  // Only files the user chose; files Mochi puts in are not re-checked.
  document.addEventListener('change', e => {
    const t = e.composedPath()[0];
    if (e.isTrusted && t?.tagName === 'INPUT' && t.type === 'file') checkUpload(t);
  }, true);

  // ---------- drag things onto Mochi ----------
  let dragged = null;
  document.addEventListener('dragstart', e => {
    if (!e.isTrusted || pal.hidden) return;
    const t = e.composedPath()[0], node = t?.nodeType === 1 ? t : t?.parentElement;
    if (node?.tagName === 'IMG') dragged = { kind: 'image', src: node.currentSrc || node.src };
    else if (t === node && node?.closest('a[href]')) { const a = node.closest('a[href]'); dragged = { kind: 'link', url: a.href, title: a.textContent.trim() }; }
    else dragged = { kind: 'text', sel: M.selected() };
    pet.pause(); // hold still so it is easy to hit
  }, true);
  document.addEventListener('dragend', () => { dragged = null; if (shown()) pet.resume(); }, true);
  const usable = e => ['Files', 'text/uri-list', 'text/plain'].some(t => e.dataTransfer.types.includes(t));
  let over = false;
  pal.addEventListener('dragenter', e => { if (usable(e)) { e.preventDefault(); if (!over) pet.catching(true); over = true; } });
  pal.addEventListener('dragover', e => { if (usable(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  pal.addEventListener('dragleave', () => { if (over) { over = false; pet.catching(false); } });
  pal.addEventListener('drop', e => {
    if (!e.isTrusted || !usable(e)) return;
    e.preventDefault(); e.stopPropagation();
    over = false; pet.catching(false);
    const d = e.dataTransfer, from = dragged;
    dragged = null;
    const file = d.files[0], uri = d.getData('text/uri-list').split(/\r?\n/).find(l => l && !l.startsWith('#')), text = d.getData('text/plain').trim();
    if (from?.kind === 'image') return dropImage(() => loadImage(from.src), from.src.split(/[?#]/)[0].split('/').pop() || 'picture');
    if (from?.kind === 'link') return dropLink(from.url, from.title);
    if (from?.kind === 'text' && text) return M.explainText(text, from.sel);
    // Dragged from another window or from the computer.
    if (file) return file.type.startsWith('image/') ? dropImage(async () => file, file.name) : say('I can only resize images.', [], 5000);
    if (uri && /^https?:/.test(uri)) return dropLink(uri, '');
    if (text) M.explainText(text);
  });

  async function dropLink(url, title) {
    if (!/^https?:\/\//.test(url)) return say('I can save only normal web links.', [], 5000);
    if (chrome.extension.inIncognitoContext) return say('I do not save anything from private windows.', [], 5000);
    const cfg = M.settings();
    const ok = await send({ type: 'saveTab', tab: { url, title: (title || url).slice(0, 150), note: '', days: cfg.tabDays, scrollY: 0 } });
    if (ok === true) flash('thumb'); else say('I could not save that link.', [], 5000);
  }
  async function loadImage(src) {
    if (/^(data:image\/|blob:)/.test(src)) return (await fetch(src)).blob();
    const r = await send({ type: 'fetchImage', url: src });
    if (!r?.data) throw new Error(r?.error || 'I could not get that picture.');
    return new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: r.type });
  }
  let imageRun = 0;
  function dropImage(load, name) {
    const my = ++imageRun;
    const cancel = ['Cancel', () => { imageRun++; hideBubble(); }];
    const convert = async kb => {
      say('Working…', [cancel]);
      try {
        const source = await load();
        const r = await fixImage(source, 'image/jpeg', kb * 1024, 2000);
        if (my !== imageRun) return;
        const out = renamed(name.includes('.') ? name : name + '.img', 'image/jpeg');
        const boxes = [...document.querySelectorAll('input[type=file]')].filter(i => !i.disabled && accepts(i.accept, 'image/jpeg', out));
        const actions = [['Download', () => {
          const a = document.createElement('a'), url = URL.createObjectURL(r.blob);
          a.href = url; a.download = out; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); hideBubble(); flash('thumb');
        }]];
        // Offer the upload box only when there is no doubt which one.
        if (boxes.length === 1) actions.push(['Put in upload box', () => { put(boxes[0], r.blob, out); hideBubble(); flash('thumb'); }]);
        say(`Ready: ${size(r.blob.size)}, ${r.width} x ${r.height} px JPG.`, [...actions, cancel]);
      } catch (e) { if (my === imageRun) say(e.message, [cancel]); }
    };
    say('Resize this picture to a JPG:', [...[50, 200, 500].map(kb => [`Under ${kb} KB`, () => convert(kb)]), cancel]);
  }

  // ---------- task backpack ----------
  const summary = p => `${p.name}${p.next ? `\nNext: ${p.next}` : ''}\n${p.tabs} tab(s), ${p.clips} highlight(s)`;
  function showPack(p) {
    say(summary(p), [
      ['Open all', async () => { hideBubble(); const r = await send({ type: 'packOpen', id: p.id }); if (r?.error) say(r.error); }],
      ['Open panel', () => { hideBubble(); send({ type: 'openPanel', view: 'pack' }); }],
      ['Close', hideBubble]]);
  }
  async function loadPack() {
    const p = await send({ type: 'packForUrl', url: location.href });
    pack = p && !p.error ? p : null;
    if (!offer) refresh();
  }
  async function welcome() {
    const p = await send({ type: 'takeWelcome' });
    if (!p || p.error) return;
    // The user asked to open this backpack, so show the last note right away.
    const actions = [['Got it', () => { hideBubble(); if (offer?.kind === 'draft') refresh(); }]];
    say('Welcome back to ' + summary(p), actions);
  }
  M.onKeep(async text => {
    const r = await send({ type: 'clip', text });
    if (r?.name) { flash('thumb'); loadPack(); } else say(r?.error || 'I could not keep that.', [], 6000);
  });

  // ---------- local habits ----------
  M.onDropped(side => send({ type: 'learn', event: 'side', side }));
  function favourite(l) {
    const s = l?.sides; if (!s) return '';
    const total = s.left + s.right;
    if (total < 3) return '';
    return s.left / total >= 0.7 ? 'left' : s.right / total >= 0.7 ? 'right' : '';
  }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local') return;
    if (c.learned) pet.prefer(favourite(c.learned.newValue));
    if (Object.keys(c).some(k => k.startsWith('b:'))) loadPack();
  });

  chrome.runtime.onMessage.addListener((m, sender) => {
    if (sender.id !== chrome.runtime.id) return;
    if (m.type === 'lowMemory') lowMemory();
    if (m.type === 'urlChanged') {
      // A jump within the same page keeps whatever Mochi is holding.
      if (M.pageChanged()) { waiting = null; end(); }
      loadPack();
    }
  });

  M.ready.then(async hadSpot => {
    const l = await send({ type: 'learned' });
    pet.prefer(favourite(l));
    if (!hadSpot) pet.startOn(favourite(l));
    await loadPack();
    welcome();
  });
})();
