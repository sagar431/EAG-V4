// DevKit service worker: toolbar click opens the side panel; context menus route selected text to tools;
// alarms run DevKit Agent watches in the background and notify once when a condition is met.
import { checkWatch, ALARM_PREFIX } from './lib/watch.js';

const MENU = [
  ['count-words', 'Count words', 'word-counter'],
  ['edit-markdown', 'Open in Markdown Editor', 'markdown-editor'],
  ['devkit-detect', 'Open in DevKit (auto-detect)', null],
  ['devkit-json', 'Format JSON', 'json-formatter'],
  ['devkit-jwt', 'Decode JWT', 'jwt-decoder'],
  ['devkit-base64', 'Decode Base64', 'base64-decoder'],
  ['devkit-url-decode', 'Decode URL', 'url-decoder'],
  ['devkit-timestamp', 'Convert timestamp', 'timestamp-converter'],
  ['devkit-regex', 'Test with a regex', 'regex-tester'],
  ['devkit-diff', 'Compare (diff)', 'diff-checker'],
  ['devkit-hash', 'Hash text', 'hash-generator'],
  ['devkit-case', 'Convert case (camelCase)', 'camel-case'],
];

const contextual = [
  ['image-compressor','Compress this image','image'], ['image-converter','Convert this image','image'],
  ['remove-background','Remove background','image'], ['exif-viewer','View/remove EXIF','image'],
  ['qr-page','QR code for this page','page'], ['qr-link','QR code for this link','link'],
];

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'screenshot-studio' && tab?.windowId !== undefined) {
    chrome.sidePanel.open({windowId:tab.windowId}).catch(() => {});
    chrome.storage.session.set({inbox:{tool:command,text:'',at:Date.now()}});
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'devkit-root', title: 'DevKit', contexts: ['selection', 'link', 'page', 'image'] });
    for (const [id,title,context] of contextual) chrome.contextMenus.create({id, title, parentId:'devkit-root', contexts:[context]});
    for (const [id, title] of MENU) chrome.contextMenus.create({ id, parentId: 'devkit-root', title, contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'devkit-clean-link', parentId: 'devkit-root', title: 'Clean this link', contexts: ['link'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  let text = info.selectionText ?? '';
  let tool = MENU.find(([id]) => id === info.menuItemId)?.[2] ?? null;
  if (info.menuItemId === 'devkit-clean-link') { text = info.linkUrl ?? ''; tool = 'url-cleaner'; }
  const entry = contextual.find(([id]) => id === info.menuItemId);
  const imageUrl = entry?.[2] === 'image' ? info.srcUrl : undefined;
  if (entry) {
    tool = imageUrl ? entry[0] : 'qr-code-generator';
    text = imageUrl ? '' : info.linkUrl || info.pageUrl || '';
  }
  if (!text && !imageUrl) return;
  // sidePanel.open must be called synchronously inside the user gesture, before any await.
  const opening = tab?.windowId !== undefined ? chrome.sidePanel.open({ windowId: tab.windowId }) : Promise.resolve();
  // The selected text stays in session storage (memory only) for at most a minute until the panel reads it.
  const inbox = {text: text.slice(0, 500000), tool, at: Date.now()};
  if (imageUrl) inbox.imageUrl = imageUrl;
  chrome.storage.session.set({inbox}).catch(() => {
    if (imageUrl) chrome.storage.session.set({inbox: {
      tool, at:Date.now(), inputError:'The image is too large for the context menu. Save it locally and drop it here.'
    }});
  });
  opening.catch(() => {});
});

// Background watches created by the agent's create_watch tool.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const env = { fetch: (...a) => fetch(...a), chrome, now: () => Date.now() };
  checkWatch(alarm.name.slice(ALARM_PREFIX.length), env).catch((e) => console.warn('DevKit watch check failed:', e.message));
});

// Clicking a watch notification opens DevKit Agent.
chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith(ALARM_PREFIX)) return;
  chrome.notifications.clear(id);
  chrome.windows.getLastFocused().then((w) => chrome.sidePanel.open({ windowId: w.id })).catch(() => {});
  chrome.storage.session.set({ inbox: { tool: 'devkit-agent', text: '', at: Date.now() } });
});
