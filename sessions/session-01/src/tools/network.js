// IPv4/IPv6 network calculators.
import { h, debounce } from '../ui/dom.js';
import { output, errorBox, options, input, button, notice, kvTable, field, dataTable, segmented } from '../ui/components.js';
import * as N from '../lib/network.js';

function simple(root, { label, value, placeholder, run, extra = [] }) {
  const err = errorBox();
  const out = h('div');
  const q = input({ value, mono: true, placeholder, oninput: debounce(go, 120), label });
  q.classList.add('wide');
  function go() {
    if (!q.value.trim()) { out.replaceChildren(); err.clear(); return; }
    try { out.replaceChildren(...[].concat(run(q.value.trim()))); err.clear(); } catch (e) { err.show(e.message); out.replaceChildren(); }
  }
  root.append(field(label, q), ...extra.map((x) => (typeof x === 'function' ? x(q, go) : x)), err, out);
  go();
  return { q, go };
}

const examples = (list) => (q, go) => h('div.chips', list.map((v) => h('button.chip.mono', { type: 'button', onclick: () => { q.value = v; go(); } }, v)));

export default [
  {
    id: 'subnet-calculator', name: 'Subnet / CIDR Calculator', category: 'Network', tags: [], description: 'Network, broadcast, host range and mask for any IPv4 CIDR', keywords: 'subnet cidr calculator ipv4 netmask broadcast hosts',
    render(root, ctx) {
      const test = input({ placeholder: 'Check if an IP is in this network', mono: true, label: 'Test IP' });
      const testOut = h('div');
      const { q } = simple(root, {
        label: 'IPv4 CIDR', value: ctx.input ?? '192.168.10.77/26', placeholder: '10.0.0.0/16 or 10.0.0.1 255.255.255.0',
        extra: [examples(['10.0.0.0/8', '172.16.5.4/20', '192.168.1.0/24', '100.64.3.9/10', '203.0.113.7/31'])],
        run: (v) => {
          const i = N.cidrInfo(v);
          return [kvTable([['CIDR', i.cidr], ['Address', i.address], ['Network', i.network], ['Broadcast', i.broadcast], ['Netmask', i.netmask], ['Wildcard (ACL)', i.wildcard], ['First host', i.firstHost], ['Last host', i.lastHost], ['Total addresses', i.totalAddresses.toLocaleString()], ['Usable hosts', i.usableHosts.toLocaleString()], ['Class', i.class], ['Scope', i.scope], ['Binary netmask', i.binaryMask], ['Binary address', i.binaryAddress], ['Hex', i.hex]]),
            h('div.bitbar', [...i.binaryAddress.replace(/\./g, '')].map((b, idx) => h(`span.${idx < i.prefix ? 'net' : 'host'}`, b))), h('div.hint', `${i.prefix} network bits · ${32 - i.prefix} host bits`)];
        },
      });
      const check = () => {
        if (!test.value.trim()) { testOut.replaceChildren(); return; }
        try { const inside = N.cidrInfo(q.value).contains(test.value.trim()); testOut.replaceChildren(h(`div.status.${inside ? 'ok' : 'bad'}`, inside ? `✓ ${test.value} is inside ${N.cidrInfo(q.value).cidr}` : `✗ ${test.value} is outside ${N.cidrInfo(q.value).cidr}`)); } catch (e) { testOut.replaceChildren(notice(e.message, 'warn')); }
      };
      test.addEventListener('input', debounce(check, 120));
      q.addEventListener('input', debounce(check, 150));
      root.append(h('h3', 'Membership test'), test, testOut);
    },
  },
  {
    id: 'subnet-splitter', name: 'Subnet Splitter', category: 'Network', tags: [], description: 'Divide a network into equal smaller subnets', keywords: 'subnet split divide vlsm cidr',
    render(root) {
      const err = errorBox();
      const out = h('div');
      const csv = output({ rows: 6, label: 'CSV', filename: 'subnets.csv', mime: 'text/csv' });
      const net = input({ value: '10.20.0.0/22', mono: true, oninput: debounce(() => run(), 120), label: 'Network' });
      const by = segmented([['count', 'Number of subnets'], ['prefix', 'New prefix']], { value: 'count', onchange: () => run() });
      const val = input({ type: 'number', value: '8', min: 1, max: 4096, oninput: debounce(() => run(), 120), label: 'Value' });
      val.classList.add('narrow');
      function run() {
        try {
          const r = N.splitSubnet(net.value, by.value === 'count' ? { count: Number(val.value) } : { newPrefix: Number(val.value) });
          err.clear();
          out.replaceChildren(h('div.status', `${r.total.toLocaleString()} × /${r.newPrefix} subnets · ${r.hostsEach.toLocaleString()} usable hosts each${r.truncated ? ` · showing first ${r.subnets.length}` : ''}`),
            dataTable([{ key: 'cidr', label: 'Subnet' }, { key: 'firstHost', label: 'First host' }, { key: 'lastHost', label: 'Last host' }, { key: 'broadcast', label: 'Broadcast' }, { key: 'usableHosts', label: 'Hosts' }], r.subnets));
          csv.set(['subnet,first_host,last_host,broadcast,usable_hosts', ...r.subnets.map((s) => [s.cidr, s.firstHost, s.lastHost, s.broadcast, s.usableHosts].join(','))].join('\n'));
        } catch (e) { err.show(e.message); out.replaceChildren(); csv.set(''); }
      }
      root.append(field('Network (CIDR)', net), options(by, val), err, out, csv);
      run();
    },
  },
  {
    id: 'ip-range-to-cidr', name: 'IP Range to CIDR', category: 'Network', tags: [], description: 'The smallest set of CIDR blocks covering a range', keywords: 'ip range cidr convert firewall allowlist',
    render(root) {
      const err = errorBox();
      const out = output({ rows: 8, label: 'CIDR blocks', filename: 'cidrs.txt' });
      const a = input({ value: '192.168.0.10', mono: true, oninput: debounce(() => run(), 120), label: 'Start IP' });
      const b = input({ value: '192.168.1.37', mono: true, oninput: debounce(() => run(), 120), label: 'End IP' });
      function run() {
        try {
          const list = N.rangeToCidrs(a.value.trim(), b.value.trim());
          const total = N.ipv4ToInt(b.value.trim()) - N.ipv4ToInt(a.value.trim()) + 1;
          out.set(list.join('\n'), `${list.length} blocks · ${total.toLocaleString()} addresses`);
          err.clear();
        } catch (e) { err.show(e.message); out.set(''); }
      }
      root.append(h('div.row', field('Start IP', a), field('End IP', b)), err, out);
      run();
    },
  },
  {
    id: 'ipv6-calculator', name: 'IPv6 Calculator', category: 'Network', tags: [], description: 'Compress, expand and analyse IPv6 addresses and prefixes', keywords: 'ipv6 calculator compress expand prefix subnet',
    render(root, ctx) {
      simple(root, {
        label: 'IPv6 address (optional /prefix)', value: ctx.input ?? '2001:0db8:85a3:0000:0000:8a2e:0370:7334/64', placeholder: '2001:db8::1/48',
        extra: [examples(['::1', 'fe80::1ff:fe23:4567:890a/64', '2001:db8:abcd:12::/56', '::ffff:192.0.2.128', 'fd12:3456:789a::/48', 'ff02::1'])],
        run: (v) => {
          const i = N.ipv6Info(v);
          return kvTable([['Compressed', i.compressed], ['Expanded', i.expanded], ['Type', i.type], ['Network', i.network], ['Range start', i.rangeStart], ['Range end', i.rangeEnd], ['Addresses in prefix', i.totalApprox], ['/64 subnets in prefix', i.subnets64], ['Embedded IPv4', i.ipv4], ['EUI-64 MAC', i.eui64Mac], ['Integer', i.integer], ['Hex', i.hex], ['Reverse DNS', i.reverseDns]]);
        },
      });
    },
  },
  {
    id: 'ip-converter', name: 'IP Address Converter', category: 'Network', tags: [], description: 'IPv4 as integer, hex, binary and IPv4-mapped IPv6', keywords: 'ip convert integer decimal hex binary ipv4 mapped',
    render(root, ctx) {
      simple(root, {
        label: 'IPv4 (dotted, integer, hex or binary)', value: ctx.input ?? '192.168.1.42', placeholder: '3232235818 or 0xC0A8012A',
        extra: [examples(['8.8.8.8', '3232235818', '0x7F000001', '::ffff:10.0.0.1'])],
        run: (v) => {
          const f = N.ipv4Formats(N.parseIpAny(v));
          return kvTable([['Dotted decimal', f.dotted], ['Integer', f.integer], ['Hex', f.hex], ['Dotted hex', f.dottedHex], ['Dotted octal', f.octal], ['Binary', f.binary], ['IPv4-mapped IPv6', f.ipv4Mapped], ['IPv4-mapped (hex)', f.ipv4MappedHex], ['6to4 prefix', f.sixToFour], ['Reverse DNS', f.reverseDns], ['Class', f.class], ['Scope', f.scope]]);
        },
      });
    },
  },
];
