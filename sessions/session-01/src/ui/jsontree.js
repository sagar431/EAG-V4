// Collapsible JSON tree viewer with search and path copying.
import { h, copyText } from './dom.js';

const key = (k) => (typeof k === 'number' ? `[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`);

export function jsonTree(value, { expandDepth = 2, maxChildren = 500 } = {}) {
  const root = h('div.json-tree', { role: 'tree' });
  root.append(node(value, null, '$', 0));

  function node(v, k, path, depth) {
    const label = k === null ? null : h('span.jt-key', typeof k === 'number' ? String(k) : JSON.stringify(k));
    const isObj = v && typeof v === 'object';
    if (!isObj) {
      return h('div.jt-row', { role: 'treeitem', title: path }, label, label ? h('span.jt-colon', ': ') : null, prim(v),
        h('button.jt-copy', { type: 'button', title: `Copy path ${path}`, onclick: () => copyText(path, `Copied ${path}`) }, '⧉'));
    }
    const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
    const open = depth < expandDepth;
    const summary = Array.isArray(v) ? `Array(${entries.length})` : `{${entries.length} ${entries.length === 1 ? 'key' : 'keys'}}`;
    const kids = h('div.jt-children');
    let rendered = false;
    const renderKids = () => {
      if (rendered) return;
      rendered = true;
      entries.slice(0, maxChildren).forEach(([ck, cv]) => kids.append(node(cv, ck, path + key(ck), depth + 1)));
      if (entries.length > maxChildren) kids.append(h('div.jt-more', `… ${entries.length - maxChildren} more`));
    };
    const toggle = h('button.jt-toggle', { type: 'button', 'aria-expanded': String(open), onclick: () => set(toggle.getAttribute('aria-expanded') !== 'true') }, '▸');
    const wrap = h('div.jt-node', { role: 'treeitem' },
      h('div.jt-row', toggle, label, label ? h('span.jt-colon', ': ') : null, h('span.jt-summary', summary),
        h('button.jt-copy', { type: 'button', title: `Copy path ${path}`, onclick: () => copyText(path, `Copied ${path}`) }, '⧉')),
      kids);
    function set(o) {
      toggle.setAttribute('aria-expanded', String(o));
      kids.hidden = !o;
      if (o) renderKids();
    }
    wrap.expand = set;
    set(open);
    return wrap;
  }

  root.expandAll = () => {
    for (let pass = 0; pass < 40; pass++) {
      const closed = root.querySelectorAll('.jt-toggle[aria-expanded="false"]');
      if (!closed.length || root.querySelectorAll('.jt-row').length > 20000) break;
      closed.forEach((b) => b.click());
    }
  };
  root.collapseAll = () => root.querySelectorAll('.jt-toggle[aria-expanded="true"]').forEach((b) => b.click());
  root.search = (q) => {
    const term = q.trim().toLowerCase();
    root.querySelectorAll('.jt-row').forEach((r) => r.classList.toggle('hit', !!term && r.textContent.toLowerCase().includes(term)));
    const first = root.querySelector('.jt-row.hit');
    first?.scrollIntoView({ block: 'nearest' });
    return root.querySelectorAll('.jt-row.hit').length;
  };
  return root;
}

function prim(v) {
  if (v === null) return h('span.jt-null', 'null');
  if (typeof v === 'string') return h('span.jt-str', JSON.stringify(v));
  if (typeof v === 'number') return h('span.jt-num', String(v));
  return h('span.jt-bool', String(v));
}
