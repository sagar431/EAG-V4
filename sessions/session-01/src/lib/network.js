// IPv4/IPv6 address math using integers and BigInt.

export function ipv4ToInt(ip) {
  const s = ip.trim();
  const parts = s.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255 || (p.length > 1 && p[0] === '0'))) {
    throw new Error(`"${s}" is not a valid IPv4 address.`);
  }
  return parts.reduce((acc, p) => acc * 256 + Number(p), 0);
}

export const intToIpv4 = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
export const maskFromPrefix = (p) => (p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0);

export function prefixFromMask(mask) {
  const n = ipv4ToInt(mask);
  const bin = n.toString(2).padStart(32, '0');
  if (!/^1*0*$/.test(bin)) throw new Error(`${mask} is not a contiguous subnet mask.`);
  return bin.indexOf('0') === -1 ? 32 : bin.indexOf('0');
}

export function parseCidr(input) {
  const s = input.trim();
  let [ip, rest] = s.split('/');
  let prefix;
  if (rest === undefined) {
    const parts = s.split(/\s+/);
    if (parts.length === 2) { ip = parts[0]; prefix = prefixFromMask(parts[1]); } else prefix = 32;
  } else if (rest.includes('.')) prefix = prefixFromMask(rest);
  else {
    prefix = Number(rest);
    if (!/^\d+$/.test(rest) || prefix > 32) throw new Error('The prefix length must be between 0 and 32.');
  }
  return { ip: ipv4ToInt(ip), prefix };
}

export function ipv4Class(n) {
  const first = Math.floor(n / 2 ** 24);
  if (first < 128) return 'A';
  if (first < 192) return 'B';
  if (first < 224) return 'C';
  if (first < 240) return 'D (multicast)';
  return 'E (reserved)';
}

const RANGES = [
  ['0.0.0.0/8', 'This network'], ['10.0.0.0/8', 'Private (RFC 1918)'], ['100.64.0.0/10', 'Carrier-grade NAT (RFC 6598)'],
  ['127.0.0.0/8', 'Loopback'], ['169.254.0.0/16', 'Link-local'], ['172.16.0.0/12', 'Private (RFC 1918)'],
  ['192.0.0.0/24', 'IETF protocol assignments'], ['192.0.2.0/24', 'Documentation (TEST-NET-1)'], ['192.88.99.0/24', '6to4 relay (deprecated)'],
  ['192.168.0.0/16', 'Private (RFC 1918)'], ['198.18.0.0/15', 'Benchmarking'], ['198.51.100.0/24', 'Documentation (TEST-NET-2)'],
  ['203.0.113.0/24', 'Documentation (TEST-NET-3)'], ['224.0.0.0/4', 'Multicast'], ['240.0.0.0/4', 'Reserved'], ['255.255.255.255/32', 'Limited broadcast'],
];

export function ipv4Scope(n) {
  for (const [cidr, label] of RANGES) {
    const { ip, prefix } = parseCidr(cidr);
    const mask = maskFromPrefix(prefix);
    if (((n & mask) >>> 0) === ((ip & mask) >>> 0)) return label;
  }
  return 'Public';
}

export function cidrInfo(input) {
  const { ip, prefix } = parseCidr(input);
  const mask = maskFromPrefix(prefix);
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = 2 ** (32 - prefix);
  let firstHost = network + 1;
  let lastHost = broadcast - 1;
  let usable = Math.max(total - 2, 0);
  if (prefix === 31) { firstHost = network; lastHost = broadcast; usable = 2; }
  if (prefix === 32) { firstHost = network; lastHost = network; usable = 1; }
  return {
    input: `${intToIpv4(ip)}/${prefix}`,
    cidr: `${intToIpv4(network)}/${prefix}`,
    address: intToIpv4(ip),
    network: intToIpv4(network),
    broadcast: prefix >= 31 ? '—' : intToIpv4(broadcast),
    netmask: intToIpv4(mask),
    wildcard: intToIpv4(~mask >>> 0),
    firstHost: intToIpv4(firstHost),
    lastHost: intToIpv4(lastHost),
    totalAddresses: total,
    usableHosts: usable,
    prefix,
    class: ipv4Class(ip),
    scope: ipv4Scope(ip),
    binaryMask: mask.toString(2).padStart(32, '0').match(/.{8}/g).join('.'),
    binaryAddress: ip.toString(2).padStart(32, '0').match(/.{8}/g).join('.'),
    hex: `0x${ip.toString(16).toUpperCase().padStart(8, '0')}`,
    contains: (addr) => ((ipv4ToInt(addr) & mask) >>> 0) === network,
  };
}

export function splitSubnet(input, { newPrefix, count, limit = 1024 } = {}) {
  const { ip, prefix } = parseCidr(input);
  let p = newPrefix;
  if (p === undefined || p === null || p === '') {
    if (!count || count < 1) throw new Error('Enter a new prefix length or the number of subnets.');
    p = prefix + Math.ceil(Math.log2(count));
  }
  p = Number(p);
  if (p < prefix) throw new Error(`The new prefix /${p} must be larger than /${prefix}.`);
  if (p > 32) throw new Error('The resulting prefix exceeds /32. Request fewer subnets.');
  const network = (ip & maskFromPrefix(prefix)) >>> 0;
  const n = 2 ** (p - prefix);
  const size = 2 ** (32 - p);
  const shown = Math.min(n, limit);
  const subnets = Array.from({ length: shown }, (_, i) => {
    const info = cidrInfo(`${intToIpv4(network + i * size)}/${p}`);
    return { cidr: info.cidr, network: info.network, firstHost: info.firstHost, lastHost: info.lastHost, broadcast: info.broadcast, usableHosts: info.usableHosts };
  });
  return { newPrefix: p, total: n, subnets, truncated: n > shown, hostsEach: subnets[0]?.usableHosts ?? 0 };
}

export function rangeToCidrs(start, end) {
  let a = ipv4ToInt(start);
  const b = ipv4ToInt(end);
  if (a > b) throw new Error('The start address must not be after the end address.');
  const out = [];
  while (a <= b) {
    let size = 32;
    while (size > 0) {
      const mask = maskFromPrefix(size - 1);
      const blockStart = (a & mask) >>> 0;
      const blockEnd = blockStart + 2 ** (32 - (size - 1)) - 1;
      if (blockStart !== a || blockEnd > b) break;
      size--;
    }
    out.push(`${intToIpv4(a)}/${size}`);
    a += 2 ** (32 - size);
  }
  return out;
}

export function ipv4Formats(ip) {
  const n = ipv4ToInt(ip);
  return {
    dotted: intToIpv4(n),
    integer: String(n),
    hex: `0x${n.toString(16).toUpperCase().padStart(8, '0')}`,
    dottedHex: intToIpv4(n).split('.').map((o) => `0x${Number(o).toString(16).toUpperCase().padStart(2, '0')}`).join('.'),
    octal: intToIpv4(n).split('.').map((o) => `0${Number(o).toString(8)}`).join('.'),
    binary: n.toString(2).padStart(32, '0').match(/.{8}/g).join('.'),
    ipv4Mapped: `::ffff:${intToIpv4(n)}`,
    ipv4MappedHex: `::ffff:${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`,
    sixToFour: `2002:${(n >>> 16).toString(16).padStart(4, '0')}:${(n & 0xffff).toString(16).padStart(4, '0')}::/48`,
    reverseDns: `${intToIpv4(n).split('.').reverse().join('.')}.in-addr.arpa`,
    scope: ipv4Scope(n),
    class: ipv4Class(n),
  };
}

export function parseIpAny(input) {
  const s = input.trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n > 0xffffffff) throw new Error('The integer is larger than the IPv4 range.');
    return intToIpv4(n);
  }
  if (/^0x[0-9a-f]{1,8}$/i.test(s)) return intToIpv4(parseInt(s, 16));
  if (/^[01]{32}$/.test(s.replace(/[.\s]/g, ''))) return intToIpv4(parseInt(s.replace(/[.\s]/g, ''), 2));
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  return intToIpv4(ipv4ToInt(s));
}

// ---------- IPv6 ----------

export function ipv6ToBigInt(input) {
  let s = input.trim().replace(/^\[|\]$/g, '').split('%')[0];
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    s = s.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  if ((s.match(/::/g) ?? []).length > 1) throw new Error('"::" may appear only once.');
  let groups;
  if (s.includes('::')) {
    const [l, r] = s.split('::');
    const left = l ? l.split(':') : [];
    const right = r ? r.split(':') : [];
    const fill = 8 - left.length - right.length;
    if (fill < 1) throw new Error('Too many groups for "::" compression.');
    groups = [...left, ...Array(fill).fill('0'), ...right];
  } else groups = s.split(':');
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) throw new Error(`"${input.trim()}" is not a valid IPv6 address.`);
  return groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n);
}

export function bigIntToIpv6Groups(n) {
  return Array.from({ length: 8 }, (_, i) => Number((n >> BigInt((7 - i) * 16)) & 0xffffn));
}

export function expandIpv6(n) {
  return bigIntToIpv6Groups(n).map((g) => g.toString(16).padStart(4, '0')).join(':');
}

/** RFC 5952 canonical compressed form. */
export function compressIpv6(n) {
  const g = bigIntToIpv6Groups(n);
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8;) {
    if (g[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen && j - i > 1) { bestStart = i; bestLen = j - i; }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (bestStart < 0) return hex.join(':');
  const left = hex.slice(0, bestStart).join(':');
  const right = hex.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

function ipv6Type(n) {
  const top = n >> 112n;
  if (n === 0n) return 'Unspecified (::)';
  if (n === 1n) return 'Loopback (::1)';
  if (n >> 32n === 0xffffn) return 'IPv4-mapped';
  if (top >= 0xfe80n && top <= 0xfebfn) return 'Link-local unicast';
  if (top >= 0xfc00n && top <= 0xfdffn) return 'Unique local (private)';
  if (top >> 8n === 0xffn) return 'Multicast';
  if (n >> 96n === 0x20010db8n) return 'Documentation (2001:db8::/32)';
  if (top === 0x2002n) return '6to4';
  if (n >> 96n === 0x20010000n) return 'Teredo';
  if (top >= 0x2000n && top <= 0x3fffn) return 'Global unicast';
  return 'Reserved / other';
}

export function ipv6Info(input) {
  const [addr, prefixStr] = input.trim().split('/');
  const n = ipv6ToBigInt(addr);
  const prefix = prefixStr === undefined ? 128 : Number(prefixStr);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) throw new Error('The prefix length must be between 0 and 128.');
  const hostBits = BigInt(128 - prefix);
  const mask = prefix === 0 ? 0n : ((1n << 128n) - 1n) ^ ((1n << hostBits) - 1n);
  const network = n & mask;
  const last = network | ((1n << hostBits) - 1n);
  const total = 1n << hostBits;
  const info = {
    compressed: compressIpv6(n),
    expanded: expandIpv6(n),
    type: ipv6Type(n),
    prefix,
    network: `${compressIpv6(network)}/${prefix}`,
    rangeStart: expandIpv6(network),
    rangeEnd: expandIpv6(last),
    totalAddresses: total.toString(),
    totalApprox: hostBits >= 64n ? `2^${hostBits}` : total.toLocaleString('en-US'),
    subnets64: prefix <= 64 ? (1n << BigInt(64 - prefix)).toString() : 'n/a (prefix longer than /64)',
    integer: n.toString(),
    hex: `0x${n.toString(16).padStart(32, '0')}`,
    reverseDns: `${expandIpv6(n).replace(/:/g, '').split('').reverse().join('.')}.ip6.arpa`,
  };
  if (n >> 32n === 0xffffn) info.ipv4 = intToIpv4(Number(n & 0xffffffffn));
  if (info.type === 'Link-local unicast' || info.type === 'Global unicast') {
    const iid = n & 0xffffffffffffffffn;
    const bytes = Array.from({ length: 8 }, (_, i) => Number((iid >> BigInt((7 - i) * 8)) & 0xffn));
    if (bytes[3] === 0xff && bytes[4] === 0xfe) {
      bytes[0] ^= 0x02;
      info.eui64Mac = [bytes[0], bytes[1], bytes[2], bytes[5], bytes[6], bytes[7]].map((b) => b.toString(16).padStart(2, '0')).join(':');
    }
  }
  return info;
}
