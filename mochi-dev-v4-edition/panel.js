const $ = s => document.querySelector(s);
const send = m => chrome.runtime.sendMessage(m);
const fixedTab = Number(new URLSearchParams(location.search).get('tab')) || null;
// The backup pop-up window follows one tab; if that closes, use the browser's current one.
const activeTab = async () => {
  if (fixedTab) {
    const t = await chrome.tabs.get(fixedTab).catch(() => null);
    return t || (await chrome.tabs.query({ active: true, windowType: 'normal' }))[0] || {};
  }
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
};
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
  watchSpeed();
  if (b.dataset.tab === 'settings') loadSettings();
  if (b.dataset.tab === 'pack') { listTabsToPack(); renderPacks(); }
});

// ---------- task backpack ----------
const ask = async m => { const r = await send(m); if (r?.error) { say(r.error); return null; } return r; };
async function listTabsToPack() {
  const current = await activeTab();
  const tabs = (await chrome.tabs.query({ windowId: current.windowId })).filter(t => web(t.url) && !t.incognito);
  const old = new Map([...document.querySelectorAll('#packTabs input')].map(i => [i.value, i.checked]));
  $('#packTabs').replaceChildren(...tabs.map(t => {
    const label = el('label', '', 'check'), box = el('input');
    box.type = 'checkbox'; box.value = t.id; box.checked = old.get(String(t.id)) ?? t.id === current.id;
    label.append(box, el('span', t.title || t.url));
    return label;
  }));
}
$('#packCreate').onclick = async () => {
  const tabIds = [...document.querySelectorAll('#packTabs input:checked')].map(i => Number(i.value));
  if (!$('#packName').value.trim()) return say('Give the task a name.');
  if (tabIds.length > 20) return say('Choose up to 20 tabs.');
  say('Packing…');
  const r = await ask({ type: 'packCreate', name: $('#packName').value.trim(), next: $('#packNext').value.trim(), keep: Number($('#packDays').value), tabIds });
  if (!r) return;
  $('#packName').value = $('#packNext').value = '';
  say(`Packed ${r.count} tab(s).`);
};
const openCards = new Set();
async function renderPacks() {
  if ($('#pack').hidden || document.activeElement?.closest('#packs input, #packs select')) return;
  const all = await chrome.storage.local.get(null);
  const packs = Object.entries(all).filter(([k, p]) => k.startsWith('b:') && p.expires > Date.now()).sort((a, b) => b[1].updated - a[1].updated);
  $('#packs').replaceChildren(...(packs.length ? packs.map(([id, p]) => packCard(id, p, all.activePack === id)) : [el('small', 'Nothing packed yet.')]));
}
function packCard(id, p, active) {
  const li = el('li');
  // The last note comes first: it says where to pick up.
  const next = el('input'); next.value = p.next; next.maxLength = 300; next.placeholder = 'What will you do next?'; next.className = 'next';
  next.onchange = () => ask({ type: 'packEdit', id, next: next.value.trim() });
  li.append(el('b', p.name), el('small', `${p.tabs.length} tab(s), ${p.clips.length} highlight(s), ${left(p.expires)}${active ? '. Collecting highlights' : ''}`), next);
  const row = el('div', '', 'row');
  const open = button('Open all', async () => {
    if (p.tabs.length > 8 && !confirm(`Open ${p.tabs.length} tabs?`)) return;
    await ask({ type: 'packOpen', id });
  });
  open.className = 'main';
  row.append(open,
    button('Add current tab', async () => { if (await ask({ type: 'packAddTabs', id, tabIds: [(await activeTab()).id] })) say('Added.'); }),
    button('Update from open tabs', async () => { const r = await ask({ type: 'packRefresh', id }); if (r) say(`Updated ${r.count} open tab(s).`); }));
  if (!active) row.append(button('Collect highlights here', () => chrome.storage.local.set({ activePack: id })));
  row.append(button('Delete', async () => { if (confirm(`Delete "${p.name}"?`)) await ask({ type: 'packDelete', id }); }));
  const more = el('details'); more.open = openCards.has(id);
  more.ontoggle = () => openCards[more.open ? 'add' : 'delete'](id);
  more.append(el('summary', 'See contents'));
  const entry = (text, extra, list, index, url) => {
    const box = el('div', '', 'entry');
    box.append(el('span', text), el('small', extra));
    const r = el('div', '', 'row');
    if (url) r.append(button('Open', () => openAt(url)));
    r.append(button('Remove', () => ask({ type: 'packDropItem', id, list, index })));
    box.append(r); more.append(box);
  };
  p.tabs.forEach((t, i) => entry(t.title, t.draft ? `Includes ${Object.keys(t.draft.fields).length} typed field(s)` : '', 'tabs', i, t.url));
  p.clips.forEach((c, i) => entry(`“${c.text}”`, c.title, 'clips', i, c.url));
  const keep = el('select');
  for (const d of [7, 30, 90]) { const o = el('option', `${d} days`); o.value = d; keep.append(o); }
  keep.value = p.days;
  keep.onchange = () => ask({ type: 'packEdit', id, keep: Number(keep.value) });
  const label = el('label', 'Keep for'); label.append(keep); more.append(label);
  li.append(row, more);
  return li;
}
// Redraw once the user leaves a text box.
$('#packs').addEventListener('focusout', () => setTimeout(renderPacks, 100));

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
chrome.storage.onChanged.addListener((_, area) => { if (area === 'local') { render(); renderPacks(); } });

// ---------- speed (updates itself while this view is open) ----------
const MB = n => n >= 2 ** 30 ? (n / 2 ** 30).toFixed(2) + ' GB' : Math.round(n / 2 ** 20) + ' MB';
const exact = !!chrome.processes?.onUpdatedWithMemory;
const speedOpen = () => !$('#speed').hidden && document.visibilityState === 'visible';
async function showRam() {
  const m = await chrome.system.memory.getInfo(), used = m.capacity - m.availableCapacity;
  const tabs = await chrome.tabs.query({});
  $('#ram').textContent = `Whole computer: ${MB(used)} of ${MB(m.capacity)} in use. Tabs: ${tabs.length}, asleep: ${tabs.filter(t => t.discarded).length}.`;
  $('#rambar').style.width = Math.round(used / m.capacity * 100) + '%';
}
// Change rows in place so buttons do not jump while the numbers update.
const rows = new Map();
function showRows(list) {
  const ul = $('#tabList');
  for (const [k, li] of rows) if (!list.some(r => r.key === k)) { li.remove(); rows.delete(k); }
  list.forEach((r, i) => {
    let li = rows.get(r.key);
    if (!li) {
      li = el('li'); li.append(el('b'), el('small'), el('div', '', 'row'));
      rows.set(r.key, li);
    }
    li.children[0].textContent = r.title;
    li.children[1].textContent = r.detail;
    if (li.dataset.actions !== r.actionKey) {
      li.dataset.actions = r.actionKey;
      li.children[2].replaceChildren(...r.actions.map(a => button(...a)));
    }
    // Keep the order steady while the pointer is over the list.
    if (!li.isConnected) ul.append(li); else if (!ul.matches(':hover') && ul.children[i] !== li) ul.insertBefore(li, ul.children[i]);
  });
}
const tabActions = t => [['Go to', () => { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); }],
  ['Sleep', async () => { if (await safeToSleep(t)) { await chrome.tabs.discard(t.id); say('Asleep.'); refreshSpeed(); } else say('Skipped: it is active, asleep, pinned, playing sound, has typing, or cannot be checked.'); }]];

// Dev channel: real figures from Chrome's own process list.
let processes = null;
async function renderExact() {
  if (!processes) return;
  const list = Object.values(processes), tabs = new Map((await chrome.tabs.query({})).map(t => [t.id, t]));
  const missing = list.some(p => p.privateMemory === undefined);
  $('#total').textContent = `Browser: ${missing ? 'at least ' : ''}${MB(list.reduce((s, p) => s + (p.privateMemory || 0), 0))}`;
  $('#listTitle').textContent = 'Tabs, extensions and browser parts';
  showRows(list.filter(p => p.privateMemory !== undefined).sort((a, b) => b.privateMemory - a.privateMemory).slice(0, 25).map(p => {
    const mine = (p.tasks || []).map(t => tabs.get(t.tabId)).filter(Boolean);
    const names = mine.length ? mine.map(t => t.title) : (p.tasks || []).map(t => t.title);
    return { key: 'p' + p.id, title: names.join(' + ') || p.type,
      detail: `${MB(p.privateMemory)}${p.cpu === undefined ? '' : `, CPU ${p.cpu.toFixed(1)}%`}${names.length > 1 ? ' (one process, shared)' : ''}`,
      actionKey: mine.map(t => t.id).join(), actions: mine.length === 1 ? tabActions(mine[0]) : [] };
  }));
}
const onProcesses = p => { processes = p; renderExact(); };

// Runs inside a page while the Speed view is open.
function probe() {
  return { nodes: document.getElementsByTagName('*').length, frames: document.getElementsByTagName('iframe').length,
    playing: [...document.querySelectorAll('video,audio')].filter(m => !m.paused).length };
}
async function renderBasic() {
  $('#total').textContent = '';
  $('#why').hidden = false;
  $('#listTitle').textContent = 'Page size (not memory)';
  const found = await Promise.all((await chrome.tabs.query({})).filter(t => web(t.url)).map(async t => {
    if (t.discarded) return { t, score: -1, detail: 'Asleep' };
    try {
      const r = await Promise.race([chrome.scripting.executeScript({ target: { tabId: t.id }, func: probe }), new Promise((_, no) => setTimeout(no, 1500))]);
      const p = r[0].result;
      return { t, score: p.nodes + p.frames * 300 + p.playing * 3000, detail: `${p.nodes} elements, ${p.frames} frames${p.playing ? ', playing media' : ''}` };
    } catch { return { t, score: 0, detail: 'Cannot check: busy or blocked.' }; }
  }));
  found.sort((a, b) => b.score - a.score);
  showRows(found.slice(0, 15).map(({ t, detail }) => ({ key: 't' + t.id, title: t.title || t.url, detail, actionKey: String(t.id), actions: tabActions(t) })));
}
let speedTimer = 0, listening = false, busy = false, ticks = 0;
async function refreshSpeed() {
  if (!speedOpen() || busy) return;
  busy = true;
  try {
    await showRam();
    // Page checks cost more, so they run every third tick.
    if (exact) await renderExact(); else if (ticks++ % 3 === 0) await renderBasic();
    $('#live').textContent = '● Live, updated ' + new Date().toLocaleTimeString();
  } finally { busy = false; }
}
function watchSpeed() {
  clearInterval(speedTimer); speedTimer = 0;
  const on = speedOpen();
  if (exact && on !== listening) { chrome.processes.onUpdatedWithMemory[on ? 'addListener' : 'removeListener'](onProcesses); listening = on; }
  if (on) { ticks = 0; refreshSpeed(); speedTimer = setInterval(refreshSpeed, 1500); }
}
document.addEventListener('visibilitychange', watchSpeed);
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
  await refreshSpeed();
  say(n ? `Put ${n} tab(s) to sleep.` : 'No idle tab was safe to sleep.');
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
  const boxes = await toPage({ type: 'fileInputs' }) || [], chosen = $('#boxes').value;
  $('#boxes').replaceChildren(...boxes.map((b, i) => { const o = el('option', b.name + (b.accept ? ` (${b.accept})` : '')); o.value = i; return o; }));
  if (chosen && Number(chosen) < boxes.length) $('#boxes').value = chosen;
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
    i.onchange = () => setCfg({ [i.dataset.set]: i.type === 'checkbox' ? i.checked : /(Days|Secs)$/.test(i.dataset.set) ? Number(i.value) : i.value });
  });
  const t = await activeTab(), host = web(t.url) ? new URL(t.url).hostname : '';
  for (const [id, name] of [['siteHide', 'offSites'], ['siteNoDraft', 'noDraftSites']]) {
    const box = $('#' + id);
    box.disabled = !host; box.checked = cfg[name].includes(host);
    box.onchange = () => setCfg({ [name]: box.checked ? [...cfg[name], host] : cfg[name].filter(h => h !== host) });
  }
  const l = await send({ type: 'learned' });
  const quiet = Object.entries(l.sites).filter(([, n]) => n >= 3).map(([h]) => h);
  $('#habits').textContent = `Where you drop me: left ${l.sides.left}, right ${l.sides.right}, top ${l.sides.top}. Dismissed suggestions are shown less often. Quiet sites: ${quiet.join(', ') || 'none'}.`;
  const bytes = await chrome.storage.local.getBytesInUse(null);
  $('#usage').textContent = `Mochi is storing ${(bytes / 1024).toFixed(1)} KB. Limits: 50 drafts, 100 saved tabs and 15 backpacks.`;
}
$('#forgetHabits').onclick = async () => { await chrome.storage.local.remove('learned'); loadSettings(); say('Reset.'); };
$('#wipe').onclick = async () => {
  if (!confirm('Delete all drafts, saved tabs and backpacks?')) return;
  const keys = Object.keys(await chrome.storage.local.get(null)).filter(k => /^[dtb]:/.test(k) || k === 'activePack');
  await chrome.storage.local.remove(keys); await send({ type: 'cleanup' }); loadSettings(); say('Deleted.');
};

// Follow the user to other tabs so no view goes stale.
let follow = 0;
function currentTabChanged() {
  clearTimeout(follow);
  follow = setTimeout(() => {
    if (!$('#files').hidden && fixed) findBoxes();
    if (!$('#settings').hidden) loadSettings();
    if (!$('#pack').hidden) listTabsToPack();
    refreshSpeed();
  }, 250);
}
chrome.tabs.onActivated.addListener(currentTabChanged);
chrome.tabs.onRemoved.addListener(currentTabChanged);
chrome.tabs.onUpdated.addListener((id, info) => info.status === 'complete' && currentTabChanged());
// Refresh countdowns and drop expired rows.
setInterval(() => { if (!$('#tabs').hidden && document.visibilityState === 'visible' && !$('#tabs ul:hover')) render(); }, 30000);
// Keep the list of upload boxes current while it is in view.
setInterval(() => { const s = $('#boxes'); if (!$('#files').hidden && fixed && document.visibilityState === 'visible' && document.activeElement !== s) findBoxes(); }, 3000);

const showView = v => { if (v === 'pack') document.querySelector('nav button[data-tab=pack]').click(); };
chrome.storage.session.get('panelView').then(r => { if (r.panelView) { chrome.storage.session.remove('panelView'); showView(r.panelView); } });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'session' && c.panelView?.newValue) { chrome.storage.session.remove('panelView'); showView(c.panelView.newValue); } });

send({ type: 'cleanup' }).then(render);
send({ type: 'settings' }).then(s => ($('#days').value = s.tabDays));
