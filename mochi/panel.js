const $ = s => document.querySelector(s);
const send = m => chrome.runtime.sendMessage(m);
const fixedTab = Number(new URLSearchParams(location.search).get('tab')) || null;
const activeTab = async () => fixedTab ? chrome.tabs.get(fixedTab) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
const toPage = async (m, id) => { try { return await chrome.tabs.sendMessage(id ?? (await activeTab()).id, m); } catch { return undefined; } };
const NO_PAGE = 'I cannot work on this page. Reload it, or try a normal website.';
const say = t => ($('#msg').textContent = t);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const button = (label, fn) => { const b = el('button', label); b.onclick = fn; return b; };
function item(title, lines, actions) {
  const li = el('li'); li.append(el('b', title));
  lines.filter(Boolean).forEach(t => li.append(el('small', t)));
  const row = el('div', '', 'row'); actions.forEach(a => row.append(button(...a))); li.append(row);
  return li;
}
const left = t => { const h = Math.max(1, Math.round((t - Date.now()) / 36e5)); return h < 48 ? `deletes in ${h} h` : `deletes in ${Math.round(h / 24)} days`; };
const web = u => /^https?:\/\//.test(u || '');

document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('section').forEach(s => (s.hidden = s.id !== b.dataset.tab));
  say('');
  if (b.dataset.tab === 'speed') showRam();
  if (b.dataset.tab === 'settings') loadSettings();
});

// ---------- saved tabs and unfinished work ----------
async function openAt(url, y) {
  if (!web(url)) return;
  const tab = await chrome.tabs.create({ url });
  if (!y) return;
  const done = (id, info) => {
    if (id !== tab.id || info.status !== 'complete') return;
    chrome.tabs.onUpdated.removeListener(done);
    setTimeout(() => toPage({ type: 'scrollTo', y }, id), 500);
  };
  chrome.tabs.onUpdated.addListener(done);
}
async function render() {
  const all = Object.entries(await chrome.storage.local.get(null)).filter(([, v]) => v.expires > Date.now()).sort((a, b) => b[1].updated - a[1].updated);
  const drafts = all.filter(([k, v]) => k.startsWith('d:') && !v.submitted).map(([key, d]) =>
    item(d.title || d.url, [d.closed ? 'Tab was closed' : '', `${Object.keys(d.fields).length} field(s), ${left(d.expires)}`],
      [['Reopen', () => openAt(d.url)], ['Delete', () => send({ type: 'remove', key })]]));
  const saved = all.filter(([k]) => k.startsWith('t:')).map(([key, t]) =>
    item(t.title || t.url, [t.note, left(t.expires)], [['Open', () => openAt(t.url, t.scrollY)], ['Delete', () => send({ type: 'remove', key })]]));
  $('#drafts').replaceChildren(...(drafts.length ? drafts : [el('small', 'Nothing waiting.')]));
  $('#saved').replaceChildren(...(saved.length ? saved : [el('small', 'No saved tabs.')]));
}
async function saveTab(close) {
  const t = await activeTab();
  if (!web(t.url)) return say('Only normal web pages can be saved.');
  if (t.incognito) return say('I do not save anything from private windows.');
  const page = await toPage({ type: 'status' }, t.id);
  await send({ type: 'saveTab', tab: { url: t.url, title: t.title, note: $('#note').value.trim(), days: Number($('#days').value), scrollY: page?.scrollY || 0, draftKey: page?.key } });
  $('#note').value = '';
  say('Saved.');
  if (close) chrome.tabs.remove(t.id);
}
$('#save').onclick = () => saveTab(false);
$('#saveClose').onclick = () => saveTab(true);
chrome.storage.onChanged.addListener(render);

// ---------- speed ----------
async function showRam() {
  const m = await chrome.system.memory.getInfo(), gb = n => (n / 2 ** 30).toFixed(1);
  const tabs = await chrome.tabs.query({});
  $('#ram').textContent = `Computer memory free: ${gb(m.availableCapacity)} of ${gb(m.capacity)} GB. Tabs: ${tabs.length}, asleep: ${tabs.filter(t => t.discarded).length}.`;
}
async function safeToSleep(t) {
  if (t.active || t.discarded || t.pinned || t.audible || !t.autoDiscardable || !web(t.url)) return false;
  // If the page cannot answer, we cannot check it for typing, so leave it.
  const s = await Promise.race([toPage({ type: 'status' }, t.id), new Promise(r => setTimeout(r, 800))]);
  return !!s && !s.dirty;
}
$('#sleep').onclick = async () => {
  let n = 0;
  for (const t of await chrome.tabs.query({})) {
    if (Date.now() - (t.lastAccessed || Date.now()) < 6e5 || !(await safeToSleep(t))) continue;
    try { await chrome.tabs.discard(t.id); n++; } catch {}
  }
  await showRam();
  say(n ? `Put ${n} tab(s) to sleep.` : 'No idle tab was safe to sleep.');
};
// Runs inside a page, only when "Check my tabs" is clicked.
function probe() {
  return { nodes: document.getElementsByTagName('*').length, heap: performance.memory?.usedJSHeapSize || 0,
    frames: document.getElementsByTagName('iframe').length, playing: [...document.querySelectorAll('video,audio')].filter(m => !m.paused).length };
}
$('#scan').onclick = async () => {
  say('Checking…');
  const tabs = (await chrome.tabs.query({})).filter(t => web(t.url) && !t.discarded);
  const rows = await Promise.all(tabs.map(async t => {
    try {
      const r = await Promise.race([chrome.scripting.executeScript({ target: { tabId: t.id }, func: probe }), new Promise((_, no) => setTimeout(no, 1500))]);
      const p = r[0].result;
      // A rough ranking of page weight, not a memory or CPU measurement.
      return { t, p, score: p.nodes / 1500 + p.heap / 5e7 + p.frames / 5 + p.playing * 2 };
    } catch { return { t, p: null, score: 99 }; }
  }));
  rows.sort((a, b) => b.score - a.score);
  $('#tabList').replaceChildren(...rows.slice(0, 12).map(({ t, p, score }) => {
    const info = p ? [`${score > 4 ? 'Looks heavy' : score > 2 ? 'Medium' : 'Looks light'}: ${p.nodes} elements, ${p.frames} frames${p.playing ? ', playing media' : ''}`,
      p.heap ? `Script memory clue: about ${Math.round(p.heap / 1048576)} MB (may be shared between tabs)` : ''] : ['Not responding or blocked. It may be busy.'];
    return item(t.title || t.url, info, [['Go to', () => { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); }],
      ['Sleep', async () => { if (await safeToSleep(t)) { await chrome.tabs.discard(t.id); say('Asleep.'); showRam(); } else say('Skipped: it is active, pinned, playing sound, has typing, or cannot be checked.'); }]]);
  }));
  say('Estimates only. Heaviest-looking first.');
};
async function listExtensions() {
  const all = (await chrome.management.getAll()).filter(x => x.type === 'extension' && x.id !== chrome.runtime.id);
  all.sort((a, b) => b.enabled - a.enabled || a.name.localeCompare(b.name));
  $('#extList').replaceChildren(...all.map(x => item(x.name, [x.enabled ? 'On' : 'Off'],
    x.enabled && !x.mayDisable ? [] : [[x.enabled ? 'Turn off' : 'Turn on', async () => {
      try { await chrome.management.setEnabled(x.id, !x.enabled); listExtensions(); } catch (e) { say(e.message); }
    }]])));
}
$('#exts').onclick = async () => {
  if (await chrome.permissions.request({ permissions: ['management'] })) listExtensions();
  else say('Permission not given.');
};

// ---------- forms ----------
const form = $('#profile');
chrome.storage.local.get('profile').then(({ profile = {} }) => { for (const [k, v] of Object.entries(profile)) if (form.elements[k]) form.elements[k].value = v; });
form.onsubmit = async e => {
  e.preventDefault();
  await chrome.storage.local.set({ profile: Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()])) });
  say('Details saved.');
};
$('#forget').onclick = async () => { await chrome.storage.local.remove('profile'); form.reset(); say('Details erased.'); };
$('#fill').onclick = async () => {
  const { profile } = await chrome.storage.local.get('profile');
  if (!profile) return say('Save your details below first.');
  const t = await activeTab();
  if (!confirm(`Fill the form on ${new URL(t.url || 'about:blank').hostname || 'this page'} with your saved details?`)) return;
  const n = await toPage({ type: 'autofill', profile }, t.id);
  say(n === undefined ? NO_PAGE : `Filled ${n} field(s). Please check before sending.`);
};

// ---------- files ----------
let fixed = null;
async function findBoxes() {
  const boxes = await toPage({ type: 'fileInputs' }) || [];
  $('#boxes').replaceChildren(...boxes.map((b, i) => { const o = el('option', b.name + (b.accept ? ` (${b.accept})` : '')); o.value = i; return o; }));
  $('#attach').disabled = !boxes.length;
}
$('#convert').onclick = async () => {
  const f = $('#file').files[0];
  if (!f) return say('Choose an image first.');
  const type = $('#format').value, max = Number($('#maxKB').value) * 1024, side = Number($('#maxSide').value);
  if (!(max >= 5120) || !(side >= 100)) return say('Use at least 5 KB and 100 pixels.');
  say('Working…'); $('#result').hidden = true;
  try {
    const r = await fixImage(f, type, max, Math.min(side, 6000));
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[type];
    fixed = { blob: r.blob, name: f.name.replace(/\.[^.]+$/, '') + '-fixed.' + ext };
    URL.revokeObjectURL($('#download').href);
    const url = URL.createObjectURL(r.blob);
    Object.assign($('#download'), { href: url, download: fixed.name });
    $('#preview').hidden = ext === 'pdf'; if (ext !== 'pdf') $('#preview').src = url;
    $('#info').textContent = `${(f.size / 1024).toFixed(0)} KB to ${(r.blob.size / 1024).toFixed(0)} KB, ${r.width} x ${r.height} px. Check it is still readable.`;
    $('#result').hidden = false; say('Ready.');
    findBoxes();
  } catch (e) { say(e.message); }
};
$('#refresh').onclick = findBoxes;
$('#attach').onclick = async () => {
  if (!fixed) return;
  if (fixed.blob.size > 8e6) return say('Too big to pass to the page. Download it instead.');
  const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(fixed.blob); });
  const ok = await toPage({ type: 'attach', index: Number($('#boxes').value), name: fixed.name, mime: fixed.blob.type, data });
  say(ok ? 'Added to the upload box. Check the page shows it.' : 'The page did not take it. Use Download.');
};

// ---------- settings ----------
let cfg;
const setCfg = async patch => { cfg = { ...cfg, ...patch }; await chrome.storage.local.set({ settings: cfg }); say('Saved. New times apply to items saved from now.'); };
async function loadSettings() {
  cfg = await send({ type: 'settings' });
  document.querySelectorAll('[data-set]').forEach(i => {
    if (i.type === 'checkbox') i.checked = cfg[i.dataset.set]; else i.value = cfg[i.dataset.set] ?? '';
    i.onchange = () => setCfg({ [i.dataset.set]: i.type === 'checkbox' ? i.checked : /Days$/.test(i.dataset.set) ? Number(i.value) : i.value });
  });
  const t = await activeTab(), host = web(t.url) ? new URL(t.url).hostname : '';
  for (const [id, name] of [['siteHide', 'offSites'], ['siteNoDraft', 'noDraftSites']]) {
    const box = $('#' + id);
    box.disabled = !host; box.checked = cfg[name].includes(host);
    box.onchange = () => setCfg({ [name]: box.checked ? [...cfg[name], host] : cfg[name].filter(h => h !== host) });
  }
  const bytes = await chrome.storage.local.getBytesInUse(null);
  $('#usage').textContent = `Mochi is storing ${(bytes / 1024).toFixed(1)} KB. Limits: 50 drafts and 100 saved tabs.`;
}
$('#wipe').onclick = async () => {
  if (!confirm('Delete all drafts and saved tabs?')) return;
  const keys = Object.keys(await chrome.storage.local.get(null)).filter(k => /^[dt]:/.test(k));
  await chrome.storage.local.remove(keys); await send({ type: 'cleanup' }); loadSettings(); say('Deleted.');
};

send({ type: 'cleanup' }).then(render);
send({ type: 'settings' }).then(s => ($('#days').value = s.tabDays));
