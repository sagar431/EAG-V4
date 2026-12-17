// Tool registry and smart content detection.
import text from './text.js';
import encoding from './encoding.js';
import json from './json.js';
import regex from './regex.js';
import web from './web.js';
import dev from './dev.js';
import data from './data.js';
import markup from './markup.js';
import security from './security.js';
import network from './network.js';
import design from './design.js';
import images from './images.js';

import media from './media.js';
import pdf from './pdf.js';
import csv from './csv.js';
import writing from './writing.js';
import utilities from './utilities.js';
import invoice from './invoice.js';
import agent from './agent.js';

export const TOOLS = [...agent, ...regex, ...json, ...text, ...encoding, ...web, ...dev, ...data, ...markup, ...security, ...network, ...design, ...images, ...media, ...pdf, ...csv, ...writing, ...utilities, ...invoice];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.id, t]));

export const CATEGORIES = ['AI', 'Developer', 'JSON', 'Text', 'Encoding', 'Web', 'HTTP', 'Security', 'Generators', 'SQL', 'Data', 'Formatters', 'Playgrounds', 'Network', 'Design', 'Images', 'Files', 'Browser', 'Reference', 'PDF', 'Utilities', 'Business'];

export const WORKS_WITH = [['text', 'Text'], ['json', 'JSON'], ['html', 'HTML'], ['image', 'Image'], ['sql', 'SQL'], ['csv', 'CSV'], ['yaml', 'YAML'], ['xml', 'XML'], ['pdf', 'PDF']];

export const FEATURED = ['devkit-agent', 'regex-tester', 'diff-checker', 'jwt-decoder'];
export const POPULAR = ['color-picker', 'json-formatter', 'uuid-generator', 'mock-data-generator', 'url-cleaner', 'timestamp-converter', 'base64-encoder', 'contrast-checker', 'screenshot-studio', 'merge-pdf', 'csv-studio'];

/** Inspect arbitrary text and suggest the most relevant tools, best first. */
export function detect(input) {
  const s = input.trim();
  const out = [];
  const add = (id, reason) => { if (TOOL_MAP.has(id) && !out.some((x) => x.id === id)) out.push({ id, reason }); };
  if (!s) return out;
  const oneLine = !s.includes('\n');

  if (/^(Bearer\s+)?eyJ[\w-]+\.eyJ[\w-]+\.[\w-]*$/.test(s)) add('jwt-decoder', 'Looks like a JSON Web Token');
  if (/^curl\s/i.test(s)) add('curl-converter', 'cURL command');
  if (/^[{[]/.test(s)) {
    try { JSON.parse(s); add('json-studio', 'Valid JSON'); add('json-formatter', 'Valid JSON'); add('json-to-typescript', 'Generate types from this JSON'); } catch { add('json-validator', 'JSON with a syntax error'); }
  }
  if (/^"(?:[^"\\]|\\.)*"$/.test(s) && /\\[nt"u]/.test(s)) add('json-unescape', 'Escaped JSON string');
  if (oneLine && /^(https?:\/\/|www\.)\S+$/i.test(s)) {
    if (/[?&](utm_|fbclid|gclid|msclkid|igshid|mc_eid|si=)/i.test(s) || /amazon\.[a-z.]+\/.+\/dp\//i.test(s)) add('url-cleaner', 'URL with tracking parameters');
    if (/github\.com\//i.test(s)) add('github-url-parser', 'GitHub URL');
    add('url-parser', 'URL');
    if (s.includes('?')) add('query-string-parser', 'URL with query parameters');
  }
  if (/^git@github\.com:/.test(s)) add('github-url-parser', 'GitHub SSH URL');
  if (/%[0-9A-Fa-f]{2}/.test(s)) add('url-decoder', 'Percent-encoded text');
  if (/&(#x?[0-9a-f]+|[a-z]+);/i.test(s)) add('html-decoder', 'HTML entities');
  if (oneLine && /^-?\d{9,10}(\.\d+)?$|^-?\d{12,13}$|^\d{16}$|^\d{19}$/.test(s)) add('timestamp-converter', 'Unix timestamp');
  if (oneLine && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s)) add('timestamp-converter', 'ISO 8601 date');
  if (oneLine && (/^@(yearly|annually|monthly|weekly|daily|midnight|hourly)$/i.test(s) || /^([\d*,/-]+|\*)\s+([\d*,/-]+)\s+([\d*,/?LW-]+)\s+([\d*,/A-Za-z-]+)\s+([\d*,/A-Za-z?#L-]+)$/.test(s))) add('cron-helper', 'Cron expression');
  if (oneLine && /^\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?$/i.test(s)) add('uuid-generator', 'UUID: inspect its version and timestamp');
  if (oneLine && /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(.+\)|hsla?\(.+\)|oklch\(.+\))$/i.test(s)) { add('color-picker', 'CSS color'); add('contrast-checker', 'Check contrast'); }
  if (oneLine && /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2}|\s+(\d{1,3}\.){3}\d{1,3})?$/.test(s)) { add(s.includes('/') ? 'subnet-calculator' : 'ip-converter', 'IPv4 address'); add('subnet-calculator', 'IPv4 network'); }
  if (oneLine && /^[0-9a-f:]+(\/\d{1,3})?$/i.test(s) && s.includes(':') && (s.match(/:/g) ?? []).length >= 2) add('ipv6-calculator', 'IPv6 address');
  if (oneLine && /^v?\d+\.\d+\.\d+(-[\w.-]+)?(\+[\w.-]+)?$/.test(s)) { add('semver-parser', 'Semantic version'); add('semver-calculator', 'Bump or compare this version'); }
  if (oneLine && /^Mozilla\/\d|^(curl|Wget|python-requests|PostmanRuntime)\//.test(s)) add('user-agent-inspector', 'User-Agent string');
  if (/^<\?xml|^<([A-Za-z_][\w:.-]*)[\s>][\s\S]*<\/\1>\s*$/.test(s) && !/^<!doctype html|<html/i.test(s)) { add('xml-formatter', 'XML document'); add('xml-validator', 'Validate this XML'); }
  if (/^<!doctype html|<(html|body|div|p|span|section|head)\b/i.test(s)) { add('html-formatter', 'HTML markup'); add('html-to-pdf', 'Save this HTML as PDF'); }
  if (/^\s*(select|insert|update|delete|create|with|alter)\s/i.test(s)) { add('sql-formatter', 'SQL query'); add('sql-minifier', 'Collapse this SQL'); }
  if (!/^[{[]/.test(s) && /^[\w"'-]+:\s/m.test(s) && s.split('\n').length > 1 && !/[;{}]\s*$/m.test(s)) add('yaml-json', 'Looks like YAML');
  if (/^[^,\n]+(,[^,\n]+)+\n[^,\n]*(,[^,\n]*)+/.test(s)) add('csv-to-sql', 'CSV data');
  if (/[.\-]{2,}/.test(s) && /^[.\-/\s]+$/.test(s)) add('morse-code', 'Morse code');
  if (/^([01]{8}\s*)+$/.test(s)) add('text-binary', 'Binary text');
  if (/^((0x)?[0-9a-f]{2}[\s:,]*)+$/i.test(s) && s.replace(/[^0-9a-f]/gi, '').length >= 4 && /\s|:/.test(s)) add('hex-decoder', 'Hex bytes');
  if (/\\u[0-9a-f]{4}|\\u\{[0-9a-f]+\}/i.test(s)) add('unicode-escape', 'Unicode escapes');
  if (oneLine && s.length >= 8 && s.length % 4 !== 1 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(s) && /[A-Z]/.test(s) && /[a-z0-9]/.test(s) && !/^[a-z]+$/i.test(s)) {
    try {
      const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
      if (/^[\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]*$/.test(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))))) add('base64-decoder', 'Base64 text');
    } catch { /* not base64 */ }
  }
  if (/^data:[\w/+.-]*(;[\w=-]+)*;base64,/.test(s)) add('base64-decoder', 'Base64 data URL');
  if (/^-----BEGIN [A-Z ]+-----/.test(s)) add('jwt-decoder', 'PEM key: use it to verify a JWT');
  if (/^otpauth:\/\//.test(s)) add('totp-generator', '2FA setup link');
  if (/^(feat|fix|docs|chore|refactor|test|perf|build|ci|style|revert)(\(.+\))?!?:/.test(s)) add('conventional-commit', 'Conventional commit message');
  if (/[\u00A0\u200B-\u200D\u2060\uFEFF]/.test(s)) add('whitespace-visualizer', 'Contains invisible characters');
  const lines = s.split(/\r?\n/, 3);
  if (lines.length > 1 && [',','\t',';'].some(d => lines[0].includes(d) && lines.every(l => l.split(d).length === lines[0].split(d).length))) add('csv-studio', 'Tabular text');
  if (s.length >= 160 && s.split(/\s+/).length >= 25) add('word-counter', 'Count words in prose');
  // General text fallbacks.
  if (out.length < 4) {
    if (oneLine && s.length < 120) { add('slug-generator', 'Make a URL slug'); add('camel-case', 'Convert case'); }
    add('hash-generator', 'Hash this text');
    add('unicode-inspector', 'Inspect characters');
    add('base64-encoder', 'Encode as Base64');
    add('regex-tester', 'Test a regex against this text');
  }
  return out.slice(0, 6);
}
