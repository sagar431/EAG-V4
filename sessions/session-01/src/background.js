// DevKit service worker: toolbar click opens the side panel; context menus route selected text to tools.

const MENU = [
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

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'devkit-root', title: 'DevKit', contexts: ['selection', 'link'] });
    for (const [id, title] of MENU) chrome.contextMenus.create({ id, parentId: 'devkit-root', title, contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'devkit-clean-link', parentId: 'devkit-root', title: 'Clean this link', contexts: ['link'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  let text = info.selectionText ?? '';
  let tool = MENU.find(([id]) => id === info.menuItemId)?.[2] ?? null;
  if (info.menuItemId === 'devkit-clean-link') { text = info.linkUrl ?? ''; tool = 'url-cleaner'; }
  if (!text) return;
  // sidePanel.open must be called synchronously inside the user gesture, before any await.
  const opening = tab?.windowId !== undefined ? chrome.sidePanel.open({ windowId: tab.windowId }) : Promise.resolve();
  // The selected text stays in session storage (memory only) for at most a minute until the panel reads it.
  chrome.storage.session.set({ inbox: { text: text.slice(0, 500000), tool, at: Date.now() } });
  opening.catch(() => {});
});
