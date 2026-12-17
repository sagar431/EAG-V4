// Shared pictograms keep a tool recognizable in the catalog and its workspace.
import { h } from './dom.js';

const families = {
  AI: ['agent', 265],
  Images: ['image', 166], PDF: ['photo-page', 10], Data: ['table', 204], Text: ['type', 267],
  Security: ['lock', 38], Utilities: ['ruler', 193], Business: ['receipt', 144],
  Developer: ['terminal', 242], JSON: ['braces', 218], Encoding: ['binary', 282],
  Web: ['link', 196], HTTP: ['globe', 207], Generators: ['dice', 305], SQL: ['database', 198],
  Formatters: ['format', 252], Playgrounds: ['play', 269], Network: ['network', 182],
  Design: ['palette', 327], Files: ['layers', 44], Browser: ['globe', 206], Reference: ['table', 217],
};

const groups = {
  camera: 'screenshot-studio', compress: 'image-compressor json-minifier css-minifier html-minifier sql-minifier',
  convert: 'image-converter curl-converter yaml-json json-to-typescript number-base-converter',
  crop: 'resize-crop', 'photo-info': 'exif-viewer', eraser: 'remove-background',
  merge: 'merge-pdf', scissors: 'split-pdf regex-splitter subnet-splitter', pages: 'organize-pdf',
  'photo-page': 'images-to-pdf html-to-pdf', stamp: 'watermark-page-numbers', sign: 'sign-pdf',
  chart: 'csv-charts', count: 'word-counter', markdown: 'markdown-editor', gradient: 'gradient-generator',
  key: 'password-generator jwt-decoder jwt-generator secret-key-generator key-pair-generator ssh-key-generator rsa-key-generator',
  qr: 'qr-code-generator', ruler: 'unit-converter px-rem-converter viewport-units css-clamp-generator golden-ratio',
  search: 'regex-tester regex-extractor json-viewer jsonpath-tester unicode-inspector hex-viewer whitespace-visualizer',
  diff: 'diff-checker json-diff', check: 'json-validator xml-validator', sort: 'json-sort-keys',
  layers: 'json-flatten json-unflatten sprite-sheet-generator', clock: 'timestamp-converter unix-timestamp totp-generator',
  calendar: 'cron-helper', contrast: 'contrast-checker', clean: 'url-cleaner utm-cleaner',
  branch: 'git-branch-name conventional-commit git-commands gitignore-generator',
  dice: 'mock-data-generator mock-json-generator mock-csv-generator random-string uuid-generator nanoid-generator',
  keyboard: 'keyboard-inspector', hash: 'hash-generator file-hash', table: 'grid-calculator ascii-table',
  format: 'json-formatter sql-formatter', binary: 'base64-encoder base64-decoder regex-escape',
};
const overrides = new Map(Object.entries(groups).flatMap(([glyph, ids]) => ids.split(' ').map(id => [id, glyph])));

export function toolIcon(tool) {
  const [fallback, hue] = families[tool.category] ?? ['terminal', 240];
  const glyph = overrides.get(tool.id) ?? fallback;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', 'icons/tools.svg#' + glyph);
  svg.append(use);
  const tile = h('span.tool-symbol', { 'aria-hidden': 'true' }, svg);
  tile.style.setProperty('--symbol-hue', hue);
  return tile;
}
