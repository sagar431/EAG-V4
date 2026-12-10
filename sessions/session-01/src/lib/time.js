// Unix timestamp and date conversions with time zones.

export const COMMON_ZONES = ['UTC', 'Asia/Kolkata', 'America/New_York', 'America/Los_Angeles', 'America/Chicago', 'America/Sao_Paulo', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Shanghai', 'Australia/Sydney', 'Pacific/Auckland'];

export function allZones() {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return COMMON_ZONES;
  }
}

/** Parse a timestamp or date string. Numbers are auto-detected as s, ms, µs or ns. */
export function parseTimeInput(input, unit = 'auto') {
  const s = input.trim();
  if (!s) throw new Error('Enter a timestamp or a date.');
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    let u = unit;
    if (u === 'auto') {
      const digits = s.replace(/^-/, '').split('.')[0].length;
      u = digits <= 11 ? 's' : digits <= 14 ? 'ms' : digits <= 17 ? 'us' : 'ns';
    }
    const ms = { s: n * 1000, ms: n, us: n / 1000, ns: n / 1e6 }[u];
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) throw new Error('The timestamp is out of range.');
    return { date: d, detectedUnit: u };
  }
  if (/^now$/i.test(s)) return { date: new Date(), detectedUnit: null };
  // Treat "YYYY-MM-DD HH:mm" as local time like browsers do for the T form.
  const normalized = s.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/, '$1T$2');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) throw new Error('Could not understand this date. Try 1718000000, 2024-06-10T08:00:00Z or "June 10, 2024 14:30".');
  return { date: d, detectedUnit: null };
}

export function formatInZone(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'longOffset',
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  const offset = (p.timeZoneName ?? 'GMT').replace('GMT', '') || '+00:00';
  const hour = p.hour === '24' ? '00' : p.hour;
  return {
    iso: `${p.year}-${p.month}-${p.day}T${hour}:${p.minute}:${p.second}${offset === '+00:00' ? 'Z' : offset}`,
    readable: new Intl.DateTimeFormat('en-US', { timeZone, dateStyle: 'full', timeStyle: 'long' }).format(date),
    offset,
  };
}

export function relativeTime(date, now = new Date()) {
  const diff = (date.getTime() - now.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  for (const [u, sec] of units) {
    if (Math.abs(diff) >= sec || u === 'second') return rtf.format(Math.round(diff / sec), u);
  }
  return '';
}

export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { year: d.getUTCFullYear(), week: Math.ceil(((d - yearStart) / 86400000 + 1) / 7) };
}

export function timeFormats(date, zone = 'UTC') {
  const ms = date.getTime();
  const z = formatInZone(date, zone);
  const w = isoWeek(date);
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  return {
    unixSeconds: String(Math.floor(ms / 1000)),
    unixMilliseconds: String(ms),
    unixMicroseconds: `${ms}000`,
    iso8601Utc: date.toISOString(),
    iso8601Zone: z.iso,
    rfc2822: date.toUTCString(),
    readable: z.readable,
    relative: relativeTime(date),
    dayOfYear: Math.floor((ms - start) / 86400000),
    isoWeek: `${w.year}-W${String(w.week).padStart(2, '0')}`,
    sqlTimestamp: date.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ''),
    excelSerial: (ms / 86400000 + 25569).toFixed(6),
  };
}

export function dateDiff(a, b) {
  const ms = Math.abs(b.getTime() - a.getTime());
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, totalSeconds: s, totalDays: +(ms / 86400000).toFixed(4) };
}
