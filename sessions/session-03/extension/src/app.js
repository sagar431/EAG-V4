// DevKit app shell: search, categories, favorites, recents, routing and the selection inbox.
import { h, icon, debounce, toast } from './ui/dom.js';
import { toolIcon } from './ui/tool-icon.js';
import { droppedUrl } from './ui/components.js';
import { TOOLS, TOOL_MAP, CATEGORIES, WORKS_WITH, FEATURED, POPULAR, detect } from './tools/index.js';

const hasChrome = typeof chrome !== 'undefined' && !!chrome.storage;
const isPanel = !new URLSearchParams(location.search).has('tab');
document.documentElement.dataset.mode = isPanel ? 'panel' : 'tab';

// ---------- Persistent preferences (no tool inputs are stored) ----------
const store = {
  async get(keys) {
    if (hasChrome) return chrome.storage.local.get(keys);
    return Object.fromEntries(keys.map((k) => [k, JSON.parse(localStorage.getItem(`devkit:${k}`) ?? 'null') ?? undefined]));
  },
  async set(obj) {
    if (hasChrome) return chrome.storage.local.set(obj);
    for (const [k, v] of Object.entries(obj)) localStorage.setItem(`devkit:${k}`, JSON.stringify(v));
  },
};

const state = { favorites: new Set(), recent: [], usage: {}, sort: 'recommended', category: 'all', worksWith: 'all', query: '', theme: 'system' };

async function loadPrefs() {
  const p = await store.get(['favorites', 'recent', 'usage', 'sort', 'theme']);
  state.favorites = new Set(p.favorites ?? []);
  state.recent = p.recent ?? [];
  state.usage = p.usage ?? {};
  state.sort = p.sort ?? 'recommended';
  state.theme = p.theme ?? 'system';
  applyTheme();
}

// Saved immediately (the data is tiny) so a quick close or reload never loses a change.
const savePrefs = () => store.set({ favorites: [...state.favorites], recent: state.recent, usage: state.usage, sort: state.sort, theme: state.theme });

function applyTheme() {
  const dark = state.theme === 'dark' || (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------- Search ----------
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

function score(tool, q) {
  if (!q) return 1;
  const name = norm(tool.name);
  const hay = norm(`${tool.name} ${tool.description} ${tool.category} ${tool.keywords ?? ''} ${(tool.tags ?? []).join(' ')}`);
  const terms = norm(q).split(/\s+/).filter(Boolean);
  let s = 0;
  for (const t of terms) {
    if (name === t) s += 100;
    else if (name.startsWith(t)) s += 60;
    else if (name.split(/[\s/⇄()-]+/).some((w) => w.startsWith(t))) s += 40;
    else if (hay.includes(t)) s += 15;
    else return 0;
  }
  return s;
}

function filteredTools() {
  let list = TOOLS.map((t) => ({ t, s: score(t, state.query) })).filter((x) => x.s > 0);
  if (state.category === 'favorites') list = list.filter((x) => state.favorites.has(x.t.id));
  else if (state.category === 'recent') list = list.filter((x) => state.recent.includes(x.t.id));
  else if (state.category !== 'all') list = list.filter((x) => x.t.category === state.category);
  if (state.worksWith !== 'all') list = list.filter((x) => x.t.tags?.includes(state.worksWith));
  const rank = (t) => (FEATURED.includes(t.id) ? 0 : POPULAR.includes(t.id) ? 1 : 2);
  const cmp = {
    recommended: (a, b) => b.s - a.s || rank(a.t) - rank(b.t) || CATEGORIES.indexOf(a.t.category) - CATEGORIES.indexOf(b.t.category),
    popular: (a, b) => (state.usage[b.t.id] ?? 0) - (state.usage[a.t.id] ?? 0) || rank(a.t) - rank(b.t) || b.s - a.s,
    recent: (a, b) => idx(a.t.id) - idx(b.t.id) || b.s - a.s,
    az: (a, b) => a.t.name.localeCompare(b.t.name),
  }[state.sort];
  return list.sort(cmp).map((x) => x.t);
}
const idx = (id) => { const i = state.recent.indexOf(id); return i < 0 ? 1e6 : i; };

// ---------- Views ----------
const app = document.getElementById('app');
const content = h('div#content');
let currentTool = null;
let toolLifetime;

function card(tool) {
  const fav = state.favorites.has(tool.id);
  return h('div.card', { role: 'listitem' },
    h('a.card-link', { href: `#tool/${tool.id}`, 'data-tool': tool.id },
      toolIcon(tool), h('div.card-copy', h('strong', tool.name), h('span.desc', tool.description), h('div.card-top', h('span.cat', tool.category), (tool.tags ?? []).slice(0, 2).map((t) => h('span.tag', WORKS_WITH.find(([k]) => k === t)?.[1] ?? t))))),
    h('button.fav', { type: 'button', 'aria-pressed': String(fav), title: fav ? 'Remove from favorites' : 'Add to favorites', onclick: (e) => { e.preventDefault(); toggleFav(tool.id); renderHome(false); } }, icon('star', 14)));
}

function toggleFav(id) {
  if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
  savePrefs();
}

const searchInput = h('input#search', { type: 'search', placeholder: `Search ${TOOLS.length} tools…  ( / )`, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search tools' });
searchInput.addEventListener('input', debounce(() => { state.query = searchInput.value; if (currentTool) location.hash = ''; else renderHome(false); }, 80));
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { const first = filteredTools()[0]; if (first) openTool(first.id); }
  if (e.key === 'ArrowDown') { e.preventDefault(); app.querySelector('.card-link')?.focus(); }
});

function header() {
  const themeBtn = h('button.icon-btn', { type: 'button', title: `Theme: ${state.theme}`, onclick: () => { state.theme = { system: 'light', light: 'dark', dark: 'system' }[state.theme]; applyTheme(); savePrefs(); themeBtn.title = `Theme: ${state.theme}`; themeBtn.replaceChildren(icon(document.documentElement.dataset.theme === 'dark' ? 'moon' : 'sun')); toast(`Theme: ${state.theme}`); } }, icon(document.documentElement.dataset.theme === 'dark' ? 'moon' : 'sun'));
  const tabBtn = isPanel && hasChrome ? h('button.icon-btn', { type: 'button', title: 'Open in a full tab', onclick: () => chrome.tabs.create({ url: chrome.runtime.getURL(`panel.html?tab=1${location.hash}`) }) }, icon('external')) : null;
  return h('header.top',
    h('a.brand', { href: '#', title: 'All tools' }, h('img', { src: 'icons/icon-32.png', alt: '', width: 20, height: 20 }), h('span', 'DevKit')),
    h('div.search-wrap', icon('search'), searchInput),
    themeBtn, tabBtn);
}

function smartBox(prefill = '') {
  const ta = h('textarea.smart-input.mono', { rows: 3, placeholder: 'Paste anything: JSON, a JWT, URL, timestamp, cron, color, SQL, Base64… and DevKit suggests the right tool.', 'aria-label': 'Paste anything to detect', spellcheck: 'false' });
  ta.value = prefill;
  const list = h('div.suggestions');
  const update = () => {
    const sug = detect(ta.value);
    list.replaceChildren(...sug.map((s) => h('button.suggestion', { type: 'button', onclick: () => openTool(s.id, { input: ta.value.trim() }) }, toolIcon(TOOL_MAP.get(s.id)), h('strong', TOOL_MAP.get(s.id).name), h('span', s.reason))));
  };
  ta.addEventListener('input', debounce(update, 150));
  update();
  return h('section.smart', h('div.smart-head', icon('sparkle'), h('span', 'Smart paste · drop an image, PDF or CSV')), ta, list);
}

function renderHome(full = true, prefill) {
  toolLifetime?.abort();
  currentTool = null;
  document.title = 'DevKit';
  const tools = filteredTools();
  const browsing = !state.query && state.category === 'all' && state.worksWith === 'all' && state.sort === 'recommended';
  const chips = h('div.chips.cats', { role: 'tablist', 'aria-label': 'Categories' },
    [['all', 'All'], ['favorites', `★ Favorites${state.favorites.size ? ` (${state.favorites.size})` : ''}`], ['recent', 'Recent'], ...CATEGORIES.map((c) => [c, c])].map(([k, label]) => h(`button.chip${state.category === k ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(state.category === k), onclick: () => { state.category = k; renderHome(false); } }, label)));
  const sortSel = h('select', { 'aria-label': 'Sort', onchange: (e) => { state.sort = e.target.value; savePrefs(); renderHome(false); } }, [['recommended', 'Recommended'], ['popular', 'Most used'], ['recent', 'Recently used'], ['az', 'A–Z']].map(([v, l]) => h('option', { value: v, selected: state.sort === v }, l)));
  const worksSel = h('select', { 'aria-label': 'Works with', onchange: (e) => { state.worksWith = e.target.value; renderHome(false); } }, [['all', 'Works with: all'], ...WORKS_WITH.map(([v, l]) => [v, `Works with ${l} (${TOOLS.filter((t) => t.tags?.includes(v)).length})`])].map(([v, l]) => h('option', { value: v, selected: state.worksWith === v }, l)));
  const section = (title, list) => (list.length ? h('section', h('h2', title), h('div.grid', { role: 'list' }, list.map(card))) : null);
  const recentTools = state.recent.map((id) => TOOL_MAP.get(id)).filter(Boolean).slice(0, 6);
  const existingSmart = !full ? content.querySelector('.smart') : null;
  const body = h('main.home',
    existingSmart ?? smartBox(prefill),
    browsing ? section('Featured', FEATURED.map((id) => TOOL_MAP.get(id))) : null,
    browsing && recentTools.length ? section('Recently used', recentTools) : null,
    browsing ? section('Popular', POPULAR.map((id) => TOOL_MAP.get(id))) : null,
    h('section', h('div.list-head', h('h2', state.query ? `${tools.length} result${tools.length === 1 ? '' : 's'}` : `All tools (${tools.length})`), h('div.row', worksSel, sortSel)), chips,
      tools.length ? h('div.grid', { role: 'list' }, tools.map(card)) : h('div.empty', state.category === 'favorites' ? 'No favorites yet. Star a tool to pin it here.' : 'No tools match your search.')),
    h('footer.foot', `${TOOLS.length} tools · Everything runs locally in your browser. Nothing you paste is uploaded or stored.`));
  const editable = (t) => t?.closest?.('textarea, input, [contenteditable="true"]');
  body.addEventListener('dragover', e => { if (!editable(e.target) && (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list'))) e.preventDefault(); });
  body.addEventListener('drop', e => {
    if (editable(e.target) || e.defaultPrevented) return;
    const files = [...e.dataTransfer.files];
    if (!files.length) {
      // An image dragged from a web page arrives as a URL; the image tools can fetch it.
      const imageUrl = droppedUrl(e.dataTransfer);
      if (!imageUrl) return;
      e.preventDefault();
      const list = body.querySelector('.suggestions');
      const imgIds = ['image-compressor', 'image-converter', 'remove-background', 'resize-crop', 'exif-viewer'].filter((id) => TOOL_MAP.has(id));
      list.replaceChildren(...imgIds.map(id => h('button.suggestion', { onclick: () => openTool(id, { imageUrl }) }, toolIcon(TOOL_MAP.get(id)), TOOL_MAP.get(id).name)));
      list.scrollIntoView({ block: 'nearest' });
      return;
    }
    e.preventDefault();
    const file = files[0];
    const ids = file.type.startsWith('image/') ? ['image-compressor','image-converter','exif-viewer'] :
      /\.pdf$/i.test(file.name) ? ['merge-pdf','organize-pdf'] : /\.(csv|tsv)$/i.test(file.name) ? ['csv-studio','csv-charts'] : [];
    const list = body.querySelector('.suggestions');
    list.replaceChildren(...ids.map(id => h('button.suggestion', { onclick: () => openTool(id,{ files }) }, toolIcon(TOOL_MAP.get(id)), TOOL_MAP.get(id).name)));
    if (!ids.length) list.textContent = 'Drop an image, PDF, CSV or TSV file.';
    list.scrollIntoView({block:'nearest'});
  });
  content.replaceChildren(body);
  if (searchInput.value !== state.query) searchInput.value = state.query;
}

function openTool(id, ctx = {}) {
  pendingCtx = ctx;
  if (location.hash === `#tool/${id}`) renderTool(id); else location.hash = `tool/${id}`;
}
let pendingCtx = {};

function renderTool(id) {
  const tool = TOOL_MAP.get(id);
  if (!tool) { location.hash = ''; return; }
  toolLifetime?.abort();
  toolLifetime = new AbortController();
  currentTool = id;
  state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 20);
  state.usage[id] = (state.usage[id] ?? 0) + 1;
  savePrefs();
  document.title = `${tool.name} · DevKit`;
  const fav = h('button.icon-btn', { type: 'button', 'aria-pressed': String(state.favorites.has(id)), title: 'Favorite', onclick: () => { toggleFav(id); fav.setAttribute('aria-pressed', String(state.favorites.has(id))); } }, icon('star'));
  const body = h('div.tool-body');
  const related = TOOLS.filter((t) => t.category === tool.category && t.id !== id).slice(0, 6);
  content.replaceChildren(h('main.tool',
    h('div.tool-head', h('a.icon-btn.back', { href: '#', title: 'All tools (Esc)' }, icon('back')), toolIcon(tool), h('div', h('h1', tool.name), h('p', tool.description)), fav),
    body,
    related.length ? h('section.related', h('h2', `More ${tool.category} tools`), h('div.chips', related.map((t) => h('a.chip.tool-chip', { href: `#tool/${t.id}` }, toolIcon(t), t.name)))) : null));
  const ctx = { ...pendingCtx, signal: toolLifetime.signal, open: (tid, c) => openTool(tid, c) };
  pendingCtx = {};
  try {
    const api = tool.render(body, ctx);
    queueMicrotask(() => (api?.focus ? api.focus() : body.querySelector('textarea:not([readonly]), input:not([type=checkbox]):not([type=color]):not([type=range])')?.focus({ preventScroll: true })));
  } catch (e) {
    body.append(h('div.error', `This tool failed to load: ${e.message}`));
    console.error(e);
  }
  window.scrollTo(0, 0);
}

function route() {
  const m = location.hash.match(/^#tool\/([\w-]+)/);
  if (m) renderTool(m[1]); else renderHome(true, inboxText);
  inboxText = '';
}

// ---------- Selection inbox (context menu → side panel) ----------
let inboxText = '';
async function checkInbox() {
  if (!hasChrome || !chrome.storage.session) return false;
  const { inbox } = await chrome.storage.session.get('inbox');
  if (!inbox) return false;
  if (Date.now() - inbox.at > 60000) { await chrome.storage.session.remove('inbox'); return false; }
  await chrome.storage.session.remove('inbox');
  if (inbox.tool && TOOL_MAP.has(inbox.tool)) openTool(inbox.tool, { input: inbox.text, imageUrl: inbox.imageUrl, inputError: inbox.inputError });
  else {
    inboxText = inbox.text;
    if (location.hash) location.hash = ''; else route();
  }
  return true;
}

document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); searchInput.focus(); searchInput.select(); }
  else if (e.key === 'Escape' && currentTool && !document.activeElement?.closest('.key-pad')) { location.hash = ''; }
});

window.addEventListener('hashchange', route);

(async function start() {
  await loadPrefs();
  app.replaceChildren(header(), content);
  if (hasChrome && chrome.storage.session) {
    chrome.storage.session.onChanged?.addListener((changes) => { if (changes.inbox?.newValue) checkInbox(); });
  }
  if (!(await checkInbox())) route();
}());

export { renderHome, openTool, state };
