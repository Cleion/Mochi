// Storage, expiry and lookups. The worker sleeps when idle.
importScripts('packs.js');
const DAY = 864e5;
const DEFAULTS = { draftDays: 3, tabDays: 14, buddy: true, lively: 'playful', settleSecs: 5, drafts: true, warnClose: false, offSites: [], noDraftSites: [] };
// Backpacks expire too, but are never removed just to make room.
const LIMITS = { 'd:': 50, 't:': 100, 'b:': Infinity };
const MAX_DRAFT_CHARS = 60000;

// Run storage changes one at a time so they cannot overwrite each other.
let chain = Promise.resolve();
const locked = fn => (chain = chain.then(fn, fn));

const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get('settings')).settings });
const records = async prefix => Object.entries(await chrome.storage.local.get(null))
  .filter(([k]) => k.startsWith(prefix));

async function cleanup() {
  const all = await chrome.storage.local.get(null), now = Date.now(), drop = [];
  for (const [prefix, max] of Object.entries(LIMITS)) {
    const live = [];
    for (const [k, v] of Object.entries(all)) {
      if (!k.startsWith(prefix)) continue;
      if (v.expires <= now) drop.push(k); else live.push([k, v]);
    }
    live.sort((a, b) => b[1].updated - a[1].updated);
    drop.push(...live.slice(max).map(e => e[0]));
  }
  if (drop.length) await chrome.storage.local.remove(drop);
  await badge();
}

async function badge() {
  const n = (await records('d:')).filter(([, v]) => v.closed && !v.submitted && v.expires > Date.now()).length;
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#e8590c' });
}

async function markClosed(match) {
  const changes = {};
  for (const [k, v] of await records('d:')) if (match(v)) changes[k] = { ...v, closed: true, tabId: null };
  if (Object.keys(changes).length) await chrome.storage.local.set(changes);
  await badge();
}

// Lets page scripts of this extension share Mochi's position between tabs.
chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });

function setup() {
  chrome.alarms.create('cleanup', { periodInMinutes: 60 });
  chrome.alarms.create('memory', { periodInMinutes: 2 });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}
chrome.runtime.onInstalled.addListener(() => {
  setup();
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({ id: 'explain', title: 'Ask Mochi to explain "%s"', contexts: ['selection'] }));
  locked(cleanup);
});
// Tab IDs restart with the browser: anything still linked to a tab was closed.
chrome.runtime.onStartup.addListener(() => { setup(); locked(async () => { await markClosed(v => v.tabId != null); await cleanup(); }); });
chrome.alarms.onAlarm.addListener(a => a.name === 'memory' ? checkMemory() : locked(cleanup));

// Tell the page in front when the computer is short of memory. Mochi decides whether to show it.
async function checkMemory() {
  const m = await chrome.system.memory.getInfo();
  if (m.availableCapacity / m.capacity >= 0.12) return false;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab) await chrome.tabs.sendMessage(tab.id, { type: 'lowMemory' }).catch(() => {});
  return true;
}
async function sleepIdle() {
  let count = 0;
  for (const t of await chrome.tabs.query({})) {
    if (t.active || t.discarded || t.pinned || t.audible || !t.autoDiscardable || !isWeb(t.url)) continue;
    if (Date.now() - (t.lastAccessed || Date.now()) < 6e5) continue;
    // A page that cannot answer cannot be checked for typing, so leave it.
    const s = await Promise.race([chrome.tabs.sendMessage(t.id, { type: 'status' }).catch(() => null), new Promise(r => setTimeout(r, 800, null))]);
    if (!s || s.dirty) continue;
    try { await chrome.tabs.discard(t.id); count++; } catch {}
  }
  return { count };
}
// Pages that change their address without reloading need to be told.
chrome.tabs.onUpdated.addListener((id, info) => info.url && chrome.tabs.sendMessage(id, { type: 'urlChanged' }).catch(() => {}));

// A picture the user dragged onto Mochi. No cookies are sent.
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i;
async function fetchImage({ url }, sender) {
  const u = new URL(url);
  const own = sender.tab?.url && new URL(sender.tab.url).origin === u.origin;
  if (!/^https?:$/.test(u.protocol) || (!own && (PRIVATE_HOST.test(u.hostname) || !u.hostname.includes('.')))) throw new Error('I cannot fetch that picture.');
  const r = await fetch(u, { credentials: 'omit', signal: AbortSignal.timeout(10000) });
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/') || Number(r.headers.get('content-length')) > 8e6) throw new Error('I could not get that picture. Save it and use the Files tab.');
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > 8e6) throw new Error('That picture is too large. Save it and use the Files tab.');
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { data: btoa(s), type };
}

// What Mochi learns stays on this device and can be reset.
const LEARNED = { sides: { left: 0, right: 0, top: 0 }, offers: {}, sites: {} };
const learned = async () => ({ ...LEARNED, ...(await chrome.storage.local.get('learned')).learned });
const learn = ({ event, side, kind, host }) => locked(async () => {
  const l = structuredClone(await learned()), now = Date.now();
  if (event === 'side' && side in l.sides) {
    l.sides[side]++;
    // Halve old counts so recent habits matter more.
    if (l.sides.left + l.sides.right + l.sides.top > 20) for (const k in l.sides) l.sides[k] = Math.floor(l.sides[k] / 2);
  } else if (event === 'ignored' || event === 'accepted') {
    // Memory is about the computer; other suggestions are learned per site.
    const k = kind === 'memory' ? 'memory' : kind + '@' + host;
    if (event === 'accepted') { delete l.offers[k]; if (kind !== 'memory') delete l.sites[host]; }
    else {
      const n = (l.offers[k]?.n || 0) + 1, base = kind === 'memory' ? 30 : 10;
      l.offers[k] = { n, until: now + Math.min(base * 2 ** (n - 1), 1440) * 6e4 };
      if (kind !== 'memory') l.sites[host] = (l.sites[host] || 0) + 1;
    }
    for (const store of [l.offers, l.sites]) for (const old of Object.keys(store).slice(0, -100)) delete store[old];
  }
  await chrome.storage.local.set({ learned: l });
  return l;
});

chrome.tabs.onRemoved.addListener(id => locked(() => markClosed(v => v.tabId === id)));

const explainInTab = tab => tab?.id && chrome.tabs.sendMessage(tab.id, { type: 'explain' }).catch(() => {});
chrome.contextMenus.onClicked.addListener((_, tab) => explainInTab(tab));
chrome.commands.onCommand.addListener((c, tab) => c === 'explain' && explainInTab(tab));

async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), credentials: 'omit' });
  return r.ok ? r.json() : null;
}

async function lookup(raw) {
  const term = raw.trim().replace(/\s+/g, ' ').slice(0, 80);
  const word = term.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  let failed = 0;
  if (/^[A-Za-z][A-Za-z'-]*$/.test(word)) {
    try {
      const d = await getJSON('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word.toLowerCase()));
      const lines = d?.[0]?.meanings?.slice(0, 2).map(m => `(${m.partOfSpeech}) ${m.definitions[0].definition}`);
      if (lines?.length) return { title: d[0].word, text: lines.join('\n'), source: 'Free Dictionary API', url: d[0].sourceUrls?.[0] };
    } catch { failed++; }
  }
  try {
    const s = await getJSON('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=1&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=3&gsrsearch=' + encodeURIComponent(word));
    const p = Object.values(s?.query?.pages || {})[0];
    if (p?.extract) return { title: p.title, text: p.extract, source: 'Wikipedia (closest match)', url: p.fullurl };
  } catch { failed++; }
  return { error: failed ? 'I could not reach the lookup service.' : 'I found no explanation for this.' };
}

const looked = new Map();
const handlers = {
  ...packHandlers,
  sleepIdle: () => sleepIdle(),
  fetchImage,
  learned: () => learned(),
  learn,
  async settings() { return settings(); },
  async getDraft({ key }) {
    const d = (await chrome.storage.local.get(key))[key];
    return d && d.expires > Date.now() ? d : null;
  },
  saveDraft: ({ key, draft }, sender) => locked(async () => {
    if (sender.tab?.incognito || !key.startsWith('d:')) return false;
    if (!Object.keys(draft.fields).length) { await chrome.storage.local.remove(key); await badge(); return true; }
    if (JSON.stringify(draft.fields).length > MAX_DRAFT_CHARS) return false;
    const s = await settings(), old = (await chrome.storage.local.get(key))[key], now = Date.now();
    await chrome.storage.local.set({ [key]: { ...draft, updated: now, tabId: sender.tab?.id ?? null, closed: false,
      pinnedUntil: old?.pinnedUntil || 0, expires: Math.max(now + s.draftDays * DAY, old?.pinnedUntil || 0) } });
    // Only a new draft can push storage over its limit.
    if (!old) await cleanup(); else if (old.closed) await badge();
    return true;
  }),
  // A submit can still fail on the server, so keep a copy for one more hour.
  submitted: ({ key }) => locked(async () => {
    const d = (await chrome.storage.local.get(key))[key];
    if (d) await chrome.storage.local.set({ [key]: { ...d, submitted: true, pinnedUntil: 0, expires: Date.now() + 36e5 } });
    await badge();
  }),
  remove: ({ key }) => locked(async () => { await chrome.storage.local.remove(key); await badge(); }),
  saveTab: ({ tab }) => locked(async () => {
    const now = Date.now(), expires = now + tab.days * DAY;
    const dup = (await records('t:')).find(([, v]) => v.url === tab.url);
    await chrome.storage.local.set({ [dup ? dup[0] : 't:' + crypto.randomUUID()]: { ...tab, updated: now, expires } });
    // Keep typed work for as long as its saved tab.
    if (tab.draftKey) {
      const d = (await chrome.storage.local.get(tab.draftKey))[tab.draftKey];
      if (d) await chrome.storage.local.set({ [tab.draftKey]: { ...d, pinnedUntil: expires, expires } });
    }
    await cleanup();
    return true;
  }),
  cleanup: () => locked(cleanup),
  async lookup({ term }) {
    const k = term.trim().toLowerCase();
    if (looked.has(k)) return looked.get(k);
    const r = await lookup(term);
    if (!r.error) { if (looked.size >= 50) looked.delete(looked.keys().next().value); looked.set(k, r); }
    return r;
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === 'openPanel') {
    if (msg.view === 'pack') chrome.storage.session.set({ panelView: 'pack' });
    // Must be called straight away to keep the user's click.
    chrome.sidePanel.open({ tabId: sender.tab.id }).then(() => reply(true), () => {
      chrome.windows.create({ url: 'panel.html?tab=' + sender.tab.id, type: 'popup', width: 400, height: 640 });
      reply(false);
    });
    return true;
  }
  const h = handlers[msg.type];
  if (!h) return;
  h(msg, sender).then(reply, e => reply({ error: String(e.message || e) }));
  return true;
});
