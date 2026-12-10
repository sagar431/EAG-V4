// HTML, CSS, XML and SQL formatting/minification. Hand-written tokenizers; no DOM required.

// ---------- HTML ----------

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'param', 'keygen', 'command']);
const RAW = new Set(['script', 'style', 'pre', 'textarea', 'code']);
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'label']);

export function tokenizeHtml(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      const j = end < 0 ? src.length : end + 3;
      tokens.push({ type: 'comment', value: src.slice(i, j) });
      i = j;
    } else if (src.startsWith('<![CDATA[', i)) {
      const end = src.indexOf(']]>', i);
      const j = end < 0 ? src.length : end + 3;
      tokens.push({ type: 'cdata', value: src.slice(i, j) });
      i = j;
    } else if (/^<![a-z]/i.test(src.slice(i, i + 3)) || src.startsWith('<?', i)) {
      const end = src.indexOf('>', i);
      const j = end < 0 ? src.length : end + 1;
      tokens.push({ type: 'doctype', value: src.slice(i, j) });
      i = j;
    } else if (src[i] === '<' && /[a-zA-Z/]/.test(src[i + 1] ?? '')) {
      let j = i + 1;
      let quote = null;
      while (j < src.length) {
        const c = src[j];
        if (quote) { if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
        j++;
      }
      const raw = src.slice(i, j + 1);
      const closing = raw[1] === '/';
      const name = (raw.match(/^<\/?\s*([^\s/>]+)/)?.[1] ?? '').toLowerCase();
      const selfClosing = /\/\s*>$/.test(raw);
      tokens.push({ type: closing ? 'close' : 'open', name, value: raw, selfClosing });
      i = j + 1;
      if (!closing && RAW.has(name) && !selfClosing && (name === 'script' || name === 'style' || name === 'textarea' || name === 'pre')) {
        const re = new RegExp(`</${name}\\s*>`, 'i');
        const rest = src.slice(i);
        const m = rest.match(re);
        const end = m ? m.index : rest.length;
        if (end > 0) tokens.push({ type: 'raw', value: rest.slice(0, end), parent: name });
        i += end;
      }
    } else {
      const next = src.indexOf('<', i + 1);
      const j = next < 0 ? src.length : next;
      tokens.push({ type: 'text', value: src.slice(i, j) });
      i = j;
    }
  }
  return tokens;
}

function normalizeTag(raw) {
  // Collapse whitespace inside a tag, keeping attribute values intact.
  let out = '';
  let quote = null;
  for (const c of raw) {
    if (quote) { out += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; out += c; continue; }
    if (/\s/.test(c)) { if (!out.endsWith(' ')) out += ' '; continue; }
    out += c;
  }
  return out.replace(/\s+(\/?>)$/, '$1').replace(/<\s+/, '<');
}

export function formatHtml(src, { indent = 2, wrapAttributes = 0 } = {}) {
  const pad = typeof indent === 'string' ? indent : ' '.repeat(indent);
  const tokens = tokenizeHtml(src.replace(/\r\n?/g, '\n'));
  const lines = [];
  let depth = 0;
  let inline = '';
  const flush = () => { if (inline.trim()) lines.push(pad.repeat(depth) + inline.trim()); inline = ''; };
  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t];
    if (tok.type === 'text') {
      const text = tok.value.replace(/\s+/g, ' ');
      if (text.trim()) inline += text; else if (inline) inline += ' ';
      continue;
    }
    if ((tok.type === 'open' || tok.type === 'close') && INLINE.has(tok.name)) {
      inline += normalizeTag(tok.value);
      continue;
    }
    flush();
    if (tok.type === 'open' && !VOID.has(tok.name) && !tok.selfClosing && !RAW.has(tok.name)) {
      // Keep a block on one line when it only contains text and inline elements.
      let k = t + 1;
      let inner = '';
      let ok = false;
      while (k < tokens.length) {
        const n = tokens[k];
        if (n.type === 'close' && n.name === tok.name) { ok = true; break; }
        if (n.type === 'text') inner += n.value.replace(/\s+/g, ' ');
        else if ((n.type === 'open' || n.type === 'close') && INLINE.has(n.name)) inner += normalizeTag(n.value);
        else break;
        k++;
      }
      const line = `${normalizeTag(tok.value)}${inner.trim()}${ok ? normalizeTag(tokens[k].value) : ''}`;
      if (ok && !inner.includes('\n') && pad.repeat(depth).length + line.length <= 120 && !(wrapAttributes && normalizeTag(tok.value).length > wrapAttributes)) {
        lines.push(pad.repeat(depth) + line);
        t = k;
        continue;
      }
    }
    if (tok.type === 'open') {
      let tag = normalizeTag(tok.value);
      if (wrapAttributes && tag.length > wrapAttributes) {
        const attrs = tag.match(/\s+[^\s=>]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/g) ?? [];
        const close = tag.endsWith('/>') ? '/>' : '>';
        tag = `<${tok.name}${attrs.map((a) => `\n${pad.repeat(depth + 1)}${a.trim()}`).join('')}\n${pad.repeat(depth)}${close}`;
      }
      lines.push(pad.repeat(depth) + tag);
      if (!VOID.has(tok.name) && !tok.selfClosing) depth++;
      const raw = tokens[t + 1];
      if (raw?.type === 'raw') {
        if (raw.parent === 'pre' || raw.parent === 'textarea') {
          lines[lines.length - 1] += raw.value + (tokens[t + 2]?.type === 'close' ? normalizeTag(tokens[t + 2].value) : '');
          if (tokens[t + 2]?.type === 'close') { depth--; t += 2; } else t++;
          continue;
        }
        const body = raw.value.replace(/^\s*\n|\s+$/g, '');
        if (body.trim()) {
          const minIndent = Math.min(...body.split('\n').filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
          for (const l of body.split('\n')) lines.push(l.trim() ? pad.repeat(depth) + l.slice(minIndent) : '');
        }
        t++;
      }
    } else if (tok.type === 'close') {
      depth = Math.max(0, depth - 1);
      const last = lines[lines.length - 1];
      const openRe = new RegExp(`^\\s*<${tok.name}(\\s[^>]*)?>$`, 'i');
      if (last && openRe.test(last) && !last.includes('\n')) lines[lines.length - 1] = last + normalizeTag(tok.value);
      else lines.push(pad.repeat(depth) + normalizeTag(tok.value));
    } else if (tok.type === 'raw') {
      lines.push(tok.value);
    } else {
      lines.push(pad.repeat(depth) + tok.value.trim());
    }
  }
  flush();
  return lines.join('\n');
}

export function minifyHtml(src, { removeComments = true, collapseBooleans = false } = {}) {
  const tokens = tokenizeHtml(src);
  let out = '';
  let preDepth = 0;
  for (const tok of tokens) {
    if (tok.type === 'comment') {
      if (!removeComments || /^<!--\[if|^<!--\s*!/.test(tok.value)) out += tok.value;
    } else if (tok.type === 'text') {
      if (preDepth) { out += tok.value; continue; }
      const t = tok.value.replace(/\s+/g, ' ');
      if (t === ' ' && (/>$/.test(out) || !out)) continue;
      out += t;
    } else if (tok.type === 'raw') {
      if (tok.parent === 'script' || tok.parent === 'style') out += tok.value.trim();
      else out += tok.value;
    } else if (tok.type === 'open' || tok.type === 'close') {
      if (tok.name === 'pre' || tok.name === 'textarea') preDepth += tok.type === 'open' ? 1 : -1;
      let tag = normalizeTag(tok.value);
      if (collapseBooleans) tag = tag.replace(/\s(checked|disabled|selected|readonly|required|multiple|hidden|autofocus|defer|async)=(["'])\1?\2/gi, ' $1');
      out = out.replace(/ $/, (m) => (tok.type === 'close' || !INLINE.has(tok.name) ? (INLINE.has(tok.name) ? m : '') : m));
      out += tag;
    } else out += tok.value;
  }
  return out.trim();
}

// ---------- CSS ----------

function tokenizeCss(src) {
  const out = [];
  let i = 0;
  let buf = '';
  const push = (type, value) => { if (buf.trim()) out.push({ type: 'text', value: buf }); buf = ''; if (type) out.push({ type, value }); };
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const j = end < 0 ? src.length : end + 2;
      push('comment', src.slice(i, j));
      i = j;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      buf += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === 'u' && /^url\(/i.test(src.slice(i, i + 4))) {
      const end = src.indexOf(')', i);
      const j = end < 0 ? src.length : end + 1;
      buf += src.slice(i, j);
      i = j;
    } else if (c === '{' || c === '}' || c === ';') { push(c, c); i++; }
    else { buf += c; i++; }
  }
  push();
  return out;
}

const tidySelector = (s) => s.trim().replace(/\s+/g, ' ').replace(/\s*([>+~])\s*/g, ' $1 ').replace(/\s*,\s*/g, ', ');
function tidyDecl(s) {
  const t = s.trim().replace(/\s+/g, ' ');
  const idx = t.indexOf(':');
  if (idx < 0 || t.startsWith('@')) return t;
  return `${t.slice(0, idx).trim()}: ${t.slice(idx + 1).trim()}`;
}

export function formatCss(src, { indent = 2, selectorPerLine = true } = {}) {
  const pad = typeof indent === 'string' ? indent : ' '.repeat(indent);
  const tokens = tokenizeCss(src);
  const lines = [];
  let depth = 0;
  let pending = '';
  for (const tok of tokens) {
    if (tok.type === 'text') pending += tok.value;
    else if (tok.type === 'comment') {
      if (pending.trim()) { lines.push(pad.repeat(depth) + tidyDecl(pending)); pending = ''; }
      lines.push(pad.repeat(depth) + tok.value.trim());
    } else if (tok.type === '{') {
      const sel = tidySelector(pending);
      if (depth === 0 && lines.length && lines[lines.length - 1] !== '') lines.push('');
      const selText = selectorPerLine && !sel.startsWith('@') ? sel.split(', ').join(`,\n${pad.repeat(depth)}`) : sel;
      lines.push(`${pad.repeat(depth)}${selText} {`);
      depth++;
      pending = '';
    } else if (tok.type === ';') {
      if (pending.trim()) lines.push(`${pad.repeat(depth)}${tidyDecl(pending)};`);
      pending = '';
    } else if (tok.type === '}') {
      if (pending.trim()) lines.push(`${pad.repeat(depth)}${tidyDecl(pending)};`);
      pending = '';
      depth = Math.max(0, depth - 1);
      lines.push(`${pad.repeat(depth)}}`);
    }
  }
  if (pending.trim()) lines.push(tidyDecl(pending));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function minifyCss(src, { keepImportantComments = true } = {}) {
  const tokens = tokenizeCss(src);
  let out = '';
  for (const tok of tokens) {
    if (tok.type === 'comment') {
      if (keepImportantComments && tok.value.startsWith('/*!')) out += tok.value;
      continue;
    }
    if (tok.type === 'text') {
      // Collapse whitespace outside strings.
      let v = '';
      let q = null;
      for (const c of tok.value) {
        if (q) { v += c; if (c === q) q = null; continue; }
        if (c === '"' || c === "'") { q = c; v += c; continue; }
        if (/\s/.test(c)) { if (!/\s$/.test(v)) v += ' '; } else v += c;
      }
      v = v.trim()
        .replace(/\s*([:,>+~(])\s*/g, (m, ch, off, str) => (ch === ':' && /^(and|not|only)|@media|@supports/i.test(str) ? m.replace(/\s+/g, ' ') : ch))
        .replace(/\s*\)/g, ')')
        .replace(/(^|[\s:,(])0(?:px|em|rem|%|pt|vh|vw)(?=[\s;,)]|$)/g, '$10')
        .replace(/(^|[\s:,(])0+(\.\d)/g, '$1$2')
        .replace(/#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3\b/gi, '#$1$2$3');
      out += v;
    } else if (tok.type === ';') out += ';';
    else out += tok.value;
  }
  return out.replace(/;}/g, '}').replace(/;;+/g, ';').replace(/ and\(/g, ' and (');
}

// ---------- XML ----------

export function validateXml(src) {
  const errors = [];
  const stack = [];
  const text = src;
  let i = 0;
  let line = 1;
  let col = 1;
  let rootCount = 0;
  const advance = (to) => {
    for (; i < to; i++) { if (text[i] === '\n') { line++; col = 1; } else col++; }
  };
  const err = (msg) => { errors.push({ message: msg, line, column: col }); };
  if (/^\s+<\?xml/.test(text)) err('The XML declaration must be at the very start of the document.');
  while (i < text.length && errors.length < 20) {
    if (text[i] !== '<') {
      const next = text.indexOf('<', i);
      const end = next < 0 ? text.length : next;
      const chunk = text.slice(i, end);
      if (!stack.length && chunk.trim()) err('Text content is not allowed outside the root element.');
      const amp = chunk.match(/&(?!(?:[a-zA-Z_][\w.-]*|#\d+|#x[0-9a-fA-F]+);)/);
      if (amp) { advance(i + amp.index); err('Unescaped "&". Use &amp; instead.'); }
      advance(end);
      continue;
    }
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i);
      if (end < 0) { err('Unclosed comment.'); break; }
      advance(end + 3); continue;
    }
    if (text.startsWith('<![CDATA[', i)) {
      const end = text.indexOf(']]>', i);
      if (end < 0) { err('Unclosed CDATA section.'); break; }
      advance(end + 3); continue;
    }
    if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i);
      if (end < 0) { err('Unclosed processing instruction.'); break; }
      advance(end + 2); continue;
    }
    if (text.startsWith('<!', i)) {
      let depth = 0;
      let j = i;
      for (; j < text.length; j++) { if (text[j] === '[') depth++; else if (text[j] === ']') depth--; else if (text[j] === '>' && depth === 0) break; }
      advance(j + 1); continue;
    }
    let j = i + 1;
    let q = null;
    while (j < text.length) { const c = text[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; else if (c === '<') break; j++; }
    if (text[j] !== '>') { err('Unclosed tag: missing ">".'); advance(j); continue; }
    const tag = text.slice(i, j + 1);
    const close = tag.match(/^<\/\s*([^\s>]+)\s*>$/);
    if (close) {
      const top = stack.pop();
      if (!top) err(`Closing tag </${close[1]}> has no matching opening tag.`);
      else if (top.name !== close[1]) err(`Expected </${top.name}> (opened at line ${top.line}) but found </${close[1]}>.`);
    } else {
      const m = tag.match(/^<([A-Za-z_][\w.:-]*)([\s\S]*?)(\/?)>$/);
      if (!m) err(`Invalid tag ${tag.slice(0, 40)}.`);
      else {
        const attrs = m[2];
        const seen = new Set();
        const attrRe = /\s+([A-Za-z_][\w.:-]*)\s*=\s*("[^"]*"|'[^']*')|\s+(\S+)/g;
        let am;
        while ((am = attrRe.exec(attrs))) {
          if (am[3]) { if (am[3] !== '/') err(`Attribute "${am[3]}" is missing a quoted value.`); continue; }
          if (seen.has(am[1])) err(`Duplicate attribute "${am[1]}".`);
          seen.add(am[1]);
          if (/<|&(?!(?:[a-zA-Z_][\w.-]*|#\d+|#x[0-9a-fA-F]+);)/.test(am[2].slice(1, -1))) err(`Attribute "${am[1]}" contains an unescaped "<" or "&".`);
        }
        if (!stack.length) { rootCount++; if (rootCount > 1) err('XML documents must have exactly one root element.'); }
        if (!m[3]) stack.push({ name: m[1], line, column: col });
      }
    }
    advance(j + 1);
  }
  for (const s of stack.reverse()) errors.push({ message: `<${s.name}> is never closed.`, line: s.line, column: s.column });
  if (!rootCount && !errors.length) errors.push({ message: 'The document has no root element.', line: 1, column: 1 });
  return { valid: errors.length === 0, errors };
}

export function formatXml(src, { indent = 2, collapseEmpty = true } = {}) {
  const pad = typeof indent === 'string' ? indent : ' '.repeat(indent);
  const tokens = [];
  const re = /(<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<[^>]+>)|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) tokens.push(m[1] ? { tag: m[1] } : { text: m[2] });
  const lines = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.text !== undefined) {
      if (t.text.trim()) lines.push(pad.repeat(depth) + t.text.trim());
      continue;
    }
    const tag = t.tag;
    if (/^<\//.test(tag)) {
      depth = Math.max(0, depth - 1);
      lines.push(pad.repeat(depth) + tag);
    } else if (/^<[A-Za-z_]/.test(tag) && !/\/>$/.test(tag)) {
      const next = tokens[i + 1];
      const after = tokens[i + 2];
      if (next?.text !== undefined && after?.tag?.startsWith('</') && !next.text.includes('\n') ) {
        lines.push(pad.repeat(depth) + tag + next.text.trim() + after.tag);
        i += 2;
      } else if (collapseEmpty && next?.tag?.startsWith('</')) {
        lines.push(pad.repeat(depth) + tag.replace(/>$/, '/>').replace(/\s*\/>$/, '/>'));
        i += 1;
      } else {
        lines.push(pad.repeat(depth) + tag);
        depth++;
      }
    } else lines.push(pad.repeat(depth) + tag);
  }
  return lines.join('\n');
}

export function minifyXml(src, { removeComments = true } = {}) {
  let out = src.replace(/>\s+</g, '><').trim();
  if (removeComments) out = out.replace(/<!--[\s\S]*?-->/g, '');
  return out;
}

// ---------- SQL ----------

/** Collapse SQL onto one line. String literals, quoted identifiers and kept comments are preserved verbatim. */
export function minifySql(src, { removeComments = true } = {}) {
  const parts = []; // { kind: 'ws' | 'tok', value }
  let i = 0;
  const pushWs = () => { if (parts.length && parts[parts.length - 1].kind !== 'ws') parts.push({ kind: 'ws', value: ' ' }); };
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let j = i + 1;
      while (j < src.length) {
        if (src[j] === close && src[j + 1] === close) { j += 2; continue; }
        if (src[j] === close) break;
        if (src[j] === '\\' && c === "'") j++;
        j++;
      }
      parts.push({ kind: 'tok', value: src.slice(i, j + 1) });
      i = j + 1;
    } else if (c === '-' && src[i + 1] === '-') {
      const end = src.indexOf('\n', i);
      const j = end < 0 ? src.length : end;
      if (!removeComments) parts.push({ kind: 'tok', value: `/*${src.slice(i + 2, j).trimEnd()} */` });
      pushWs();
      i = j;
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const j = end < 0 ? src.length : end + 2;
      if (!removeComments) parts.push({ kind: 'tok', value: src.slice(i, j) });
      pushWs();
      i = j;
    } else if (/\s/.test(c)) { pushWs(); i++; }
    else { parts.push({ kind: 'tok', value: c }); i++; }
  }
  let out = '';
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (p.kind === 'ws') {
      const prev = out[out.length - 1];
      const next = parts[k + 1]?.value?.[0];
      if (!prev || !next || '(,;'.includes(prev) || '),;'.includes(next)) continue;
      out += ' ';
    } else {
      if (out.endsWith(',') && p.value !== ' ') out += ' ';
      out += p.value;
    }
  }
  return out.trim();
}
