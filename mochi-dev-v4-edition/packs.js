// Task backpack: tabs, notes, highlights and drafts for one task. Loaded by the background worker.
/* global locked, settings, records, cleanup, DAY */
const PACK = { bundles: 15, tabs: 20, clips: 30, chars: 200000, clipChars: 1000 };
const isWeb = u => /^https?:\/\//.test(u || '');
const days = d => [7, 30, 90].includes(d) ? d : 30;

async function getPack(id) {
  const p = id?.startsWith('b:') ? (await chrome.storage.local.get(id))[id] : null;
  return p && p.expires > Date.now() ? p : null;
}
async function putPack(id, p) {
  if (JSON.stringify(p).length > PACK.chars) throw new Error('This backpack is full. Remove something or start another one.');
  await chrome.storage.local.set({ [id]: { ...p, updated: Date.now() } });
}
async function newPack({ name, next = '', keep = 30 }) {
  if ((await records('b:')).filter(([, p]) => p.expires > Date.now()).length >= PACK.bundles)
    throw new Error(`You have ${PACK.bundles} backpacks. Delete one first.`);
  return ['b:' + crypto.randomUUID(), { name: (name || 'My task').slice(0, 60), next: next.slice(0, 300), tabs: [], clips: [],
    days: days(keep), expires: Date.now() + days(keep) * DAY }];
}

// Take a copy of one open tab, with any unfinished typing on it.
async function capture(tabId) {
  const t = await chrome.tabs.get(tabId);
  if (t.incognito || !isWeb(t.url)) return null;
  const page = await Promise.race([chrome.tabs.sendMessage(tabId, { type: 'status' }).catch(() => null), new Promise(r => setTimeout(r, 1500, null))]);
  const item = { url: t.url, title: (t.title || t.url).slice(0, 150), scrollY: page?.scrollY || 0 };
  if (page?.key) {
    // Wait for any save already queued, then copy it.
    const d = await locked(async () => (await chrome.storage.local.get(page.key))[page.key]);
    if (d && !d.submitted && d.expires > Date.now()) item.draft = { key: page.key, url: d.url, title: d.title, fields: d.fields };
  }
  return item;
}
async function captureMany(ids) {
  const items = [];
  for (const id of ids.slice(0, PACK.tabs)) { const x = await capture(id).catch(() => null); if (x) items.push(x); }
  return items;
}
function merge(pack, items) {
  for (const item of items) {
    const i = pack.tabs.findIndex(t => t.url === item.url);
    // A page with nothing newly typed keeps the draft packed earlier.
    if (i >= 0) pack.tabs[i] = { ...item, draft: item.draft || pack.tabs[i].draft };
    else if (pack.tabs.length < PACK.tabs) pack.tabs.push(item);
    else throw new Error(`A backpack holds up to ${PACK.tabs} tabs.`);
  }
}
async function edit(id, change) {
  return locked(async () => {
    const p = await getPack(id);
    if (!p) throw new Error('That backpack no longer exists.');
    change(p);
    await putPack(id, p);
    return true;
  });
}

const packHandlers = {
  async packCreate({ name, next, keep, tabIds }) {
    const items = await captureMany(tabIds || []); // before locking: capture needs the lock too
    return locked(async () => {
      const [id, p] = await newPack({ name, next, keep });
      merge(p, items);
      await putPack(id, p);
      await chrome.storage.local.set({ activePack: id });
      return { id, count: p.tabs.length };
    });
  },
  async packAddTabs({ id, tabIds }) {
    const items = await captureMany(tabIds);
    if (!items.length) throw new Error('Only normal web pages in regular windows can be packed.');
    return edit(id, p => merge(p, items));
  },
  // Re-copy packed pages that are open now.
  async packRefresh({ id }) {
    const p = await getPack(id);
    if (!p) throw new Error('That backpack no longer exists.');
    const urls = new Set(p.tabs.map(t => t.url)), open = (await chrome.tabs.query({})).filter(t => urls.has(t.url) && !t.discarded && !t.incognito);
    const items = await captureMany([...new Map(open.map(t => [t.url, t.id])).values()]);
    await edit(id, q => merge(q, items));
    return { count: items.length };
  },
  packEdit: ({ id, name, next, keep }) => edit(id, p => {
    if (name !== undefined) p.name = name.slice(0, 60) || p.name;
    if (next !== undefined) p.next = next.slice(0, 300);
    if (keep !== undefined) { p.days = days(keep); p.expires = Date.now() + p.days * DAY; }
  }),
  packDropItem: ({ id, list, index }) => edit(id, p => { if (list === 'tabs' || list === 'clips') p[list].splice(index, 1); }),
  packDelete: ({ id }) => locked(async () => { if (id?.startsWith('b:')) await chrome.storage.local.remove(id); return true; }),
  async packOpen({ id }) {
    const p = await getPack(id);
    if (!p?.tabs.length) throw new Error('There are no tabs to open.');
    const s = await settings();
    // Put packed typing back, without replacing anything newer.
    await locked(async () => {
      for (const { draft } of p.tabs) {
        if (!draft?.key?.startsWith('d:')) continue;
        const now = Date.now(), old = (await chrome.storage.local.get(draft.key))[draft.key];
        if (old && !old.submitted && old.expires > now) continue;
        const { key, ...saved } = draft;
        await chrome.storage.local.set({ [key]: { ...saved, updated: now, tabId: null, closed: false, expires: now + s.draftDays * DAY } });
      }
      await cleanup();
    });
    let first = null;
    for (const t of p.tabs) {
      if (!isWeb(t.url)) continue;
      const tab = await chrome.tabs.create({ url: t.url, active: !first });
      // Remember what to show when the first page is ready.
      if (!first) { first = tab; await chrome.storage.session.set({ ['welcome' + tab.id]: id }); }
    }
    await chrome.storage.local.set({ activePack: id });
    return { count: p.tabs.length };
  },
  async takeWelcome(_, sender) {
    const k = 'welcome' + sender.tab?.id, id = (await chrome.storage.session.get(k))[k];
    if (!id) return null;
    await chrome.storage.session.remove(k);
    const p = await getPack(id);
    return p && { id, name: p.name, next: p.next, tabs: p.tabs.length, clips: p.clips.length };
  },
  async packForUrl({ url }) {
    const hit = (await records('b:')).filter(([, p]) => p.expires > Date.now() && p.tabs.some(t => t.url === url))
      .sort((a, b) => b[1].updated - a[1].updated)[0];
    return hit ? { id: hit[0], name: hit[1].name, next: hit[1].next, tabs: hit[1].tabs.length, clips: hit[1].clips.length } : null;
  },
  // Keep highlighted text in the backpack in use, or start a "Quick notes" one.
  clip: ({ text }, sender) => locked(async () => {
    if (sender.tab?.incognito) throw new Error('I do not save anything from private windows.');
    let id = (await chrome.storage.local.get('activePack')).activePack, p = await getPack(id);
    if (!p) { [id, p] = await newPack({ name: 'Quick notes' }); await chrome.storage.local.set({ activePack: id }); }
    if (p.clips.length >= PACK.clips) throw new Error(`"${p.name}" already has ${PACK.clips} highlights.`);
    p.clips.push({ text: String(text).slice(0, PACK.clipChars), url: sender.tab?.url || '', title: (sender.tab?.title || '').slice(0, 150), time: Date.now() });
    await putPack(id, p);
    return { name: p.name };
  }),
};
