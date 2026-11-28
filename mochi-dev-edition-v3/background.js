// Storage, expiry and lookups. The worker sleeps when idle.
const DAY = 864e5;
const DEFAULTS = { draftDays: 3, tabDays: 14, buddy: true, lively: 'playful', settleSecs: 5, drafts: true, warnClose: false, offSites: [], noDraftSites: [] };
const LIMITS = { 'd:': 50, 't:': 100 };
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
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}
chrome.runtime.onInstalled.addListener(() => {
  setup();
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({ id: 'explain', title: 'Ask Mochi to explain "%s"', contexts: ['selection'] }));
  locked(cleanup);
});
// Tab IDs restart with the browser: anything still linked to a tab was closed.
chrome.runtime.onStartup.addListener(() => { setup(); locked(async () => { await markClosed(v => v.tabId != null); await cleanup(); }); });
chrome.alarms.onAlarm.addListener(() => locked(cleanup));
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
