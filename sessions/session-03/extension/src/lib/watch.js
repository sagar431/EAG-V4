// Watches: check a JSON value on a schedule and notify once when a condition is met.
// Used by the create_watch / list_watches / cancel_watch tools and by the background service worker.
// Pure logic plus an injected env ({ fetch, chrome, now }) so it runs in Node tests with mocks.
import { fetchJsonData, selectJson, toolError, checkFetchUrl, ensureHostPermission } from './web-tools.js';

export const STORAGE_KEY = 'watches';
export const ALARM_PREFIX = 'watch:';
export const MAX_FAILURES = 3;
export const CONDITIONS = ['above', 'below', 'equals', 'changes'];

/** Numbers from APIs or text: 4500000, "₹4,50,000", "$1,234.5", "12 345". NaN when not a number. */
export function parseNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.replace(/[\s,_$₹€£¥]/g, '').replace(/^(USD|INR|EUR|GBP)/i, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Is the condition met? `previous` is only used by "changes". */
export function conditionMet(condition, value, threshold, previous) {
  if (condition === 'changes') return previous !== undefined && !same(previous, value);
  const n = parseNumber(value);
  const t = parseNumber(threshold);
  if (condition === 'equals') return Number.isNaN(n) || Number.isNaN(t) ? String(value) === String(threshold) : n === t;
  if (Number.isNaN(n)) throw toolError(`The watched value ${JSON.stringify(value)} is not a number, so "${condition}" cannot be checked.`, { hint: 'Point json_path at a numeric field, or use condition "changes" or "equals".' });
  if (Number.isNaN(t)) throw toolError(`threshold ${JSON.stringify(threshold)} is not a number.`, { hint: 'Pass a plain number, e.g. 10 or 4500000.' });
  if (condition === 'above') return n > t;
  if (condition === 'below') return n < t;
  throw toolError(`Unknown condition "${condition}".`, { hint: `Use one of: ${CONDITIONS.join(', ')}.` });
}

export function describeCondition(w) {
  return w.condition === 'changes' ? 'changes' : `${w.condition} ${w.threshold}`;
}

/** Validate create_watch arguments. Returns normalized fields or throws a helpful error. */
export function normalizeWatchArgs(args) {
  const { url, json_path, condition, threshold, interval_minutes = 5, label } = args ?? {};
  checkFetchUrl(url);
  if (!json_path || !String(json_path).startsWith('$')) throw toolError('json_path is required and must start with $.', { hint: 'First call fetch_json to see the response, then pass the path of the value, e.g. "$.stargazers_count".' });
  if (!CONDITIONS.includes(condition)) throw toolError(`condition must be one of ${CONDITIONS.join(', ')}.`, { hint: 'Use "above" or "below" with a numeric threshold, "equals" for an exact value, or "changes".' });
  if (condition !== 'changes' && (threshold === undefined || threshold === null || threshold === '')) throw toolError(`threshold is required when condition is "${condition}".`, { hint: 'Pass the number to compare against, e.g. threshold: 10.' });
  const minutes = Number(interval_minutes);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) throw toolError('interval_minutes must be between 1 and 1440.', { hint: 'Use 5 for every five minutes, 60 for hourly.' });
  return { url: String(url).trim(), json_path: String(json_path), condition, threshold: condition === 'changes' ? null : threshold, interval_minutes: Math.round(minutes), label: String(label || `Watch ${json_path}`).slice(0, 80) };
}

function requireChrome(env) {
  const c = env?.chrome;
  if (!c?.storage?.local || !c?.alarms) throw toolError('Watches only work inside the DevKit Chrome extension.', { hint: 'Open DevKit Agent from the Chrome side panel.' });
  return c;
}

export async function loadWatches(chrome) {
  const s = await chrome.storage.local.get(STORAGE_KEY);
  return Array.isArray(s?.[STORAGE_KEY]) ? s[STORAGE_KEY] : [];
}
export async function saveWatches(chrome, list) {
  await chrome.storage.local.set({ [STORAGE_KEY]: list });
}
async function updateWatch(chrome, id, patch) {
  const list = await loadWatches(chrome);
  const i = list.findIndex((w) => w.id === id);
  if (i < 0) return null;
  list[i] = { ...list[i], ...patch };
  await saveWatches(chrome, list);
  return list[i];
}

export const OS_HINT = 'Chrome accepted the notification, but the operating system decides whether it appears. On macOS check System Settings → Notifications → Google Chrome (allow notifications, alert style Banners or Alerts) and that Focus / Do Not Disturb is off; it may also be waiting in Notification Center.';

/**
 * Ask Chrome to show a notification. Never throws. Returns what is actually known:
 *   { status: 'sent', id, at }      Chrome accepted it (display is up to the OS, see OS_HINT)
 *   { status: 'blocked', reason }   notifications for DevKit are turned off in Chrome
 *   { status: 'unavailable' }       no notifications API (outside the extension)
 *   { status: 'error', reason }     Chrome rejected the request
 */
export async function showNotification(id, title, message, env) {
  const n = env?.chrome?.notifications;
  const at = new Date((env?.now ?? Date.now)()).toISOString();
  if (!n?.create) return { status: 'unavailable', reason: 'The notifications API is not available here.', at };
  try {
    if (n.getPermissionLevel && (await n.getPermissionLevel()) === 'denied') {
      return { status: 'blocked', reason: 'Notifications for DevKit Agent are turned off in Chrome.', at };
    }
    const shownId = await n.create(id, { type: 'basic', iconUrl: 'icons/icon-128.png', title, message, priority: 2, requireInteraction: true });
    return { status: 'sent', id: shownId ?? id, at };
  } catch (e) {
    return { status: 'error', reason: e?.message ?? String(e), at };
  }
}

export async function notify(watch, value, env) {
  const msg = watch.condition === 'changes'
    ? `Value changed from ${JSON.stringify(watch.last_value)} to ${JSON.stringify(value)}.`
    : `Value is ${JSON.stringify(value)} (${describeCondition(watch)}).`;
  return showNotification(`${ALARM_PREFIX}${watch.id}`, `DevKit: ${watch.label}`, msg, env);
}

/** Plain-language summary of a notify() result for the agent and the UI. */
export function describeNotification(n) {
  if (!n) return '';
  if (n.status === 'sent') return `Chrome accepted the notification. ${OS_HINT}`;
  if (n.status === 'blocked') return `No notification was shown: ${n.reason}`;
  if (n.status === 'unavailable') return 'No notification was shown: notifications only work inside the DevKit Chrome extension.';
  return `The notification failed: ${n.reason}`;
}

/**
 * Fetch the watched value once. Returns { value } or { error, needsPermission }.
 */
export async function readWatchedValue(watch, env) {
  try {
    const r = await fetchJsonData(watch.url, env);
    return { value: selectJson(r.data, watch.json_path) };
  } catch (e) {
    return { error: e.message, needsPermission: e.code === 'needs_permission' };
  }
}

/**
 * One scheduled check. Updates storage, notifies once and clears the alarm when the condition is met,
 * and stops with status "error" on missing permission or after MAX_FAILURES failures in a row.
 */
export async function checkWatch(id, env) {
  const chrome = requireChrome(env);
  const now = env.now ?? Date.now;
  const watch = (await loadWatches(chrome)).find((w) => w.id === id);
  const alarm = `${ALARM_PREFIX}${id}`;
  if (!watch || watch.status !== 'active') { await chrome.alarms.clear(alarm); return { status: watch?.status ?? 'missing' }; }
  const checkedAt = new Date(now()).toISOString();
  const r = await readWatchedValue(watch, env);
  if (r.error) {
    const failures = (watch.failures ?? 0) + 1;
    const stop = r.needsPermission || failures >= MAX_FAILURES;
    await updateWatch(chrome, id, { failures, last_checked: checkedAt, last_error: r.error, ...(stop ? { status: 'error' } : {}) });
    if (stop) await chrome.alarms.clear(alarm);
    return { status: stop ? 'error' : 'active', error: r.error, failures };
  }
  let met;
  try {
    met = conditionMet(watch.condition, r.value, watch.threshold, watch.last_value);
  } catch (e) {
    await updateWatch(chrome, id, { status: 'error', last_checked: checkedAt, last_error: e.message, last_value: r.value });
    await chrome.alarms.clear(alarm);
    return { status: 'error', error: e.message };
  }
  if (met) {
    const notification = await notify(watch, r.value, env);
    await updateWatch(chrome, id, { status: 'triggered', triggered_at: checkedAt, last_value: r.value, last_checked: checkedAt, failures: 0, notification });
    await chrome.alarms.clear(alarm);
    return { status: 'triggered', value: r.value, notification: notification.status };
  }
  await updateWatch(chrome, id, { last_value: r.value, last_checked: checkedAt, failures: 0, last_error: null });
  return { status: 'active', value: r.value };
}

const newId = (env) => {
  const rnd = globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10);
  return `w${(env.now ?? Date.now)().toString(36)}${rnd}`;
};

const publicView = (w) => ({ id: w.id, label: w.label, url: w.url, json_path: w.json_path, condition: describeCondition(w), every_minutes: w.interval_minutes, status: w.status, last_value: w.last_value, last_checked: w.last_checked, ...(w.last_error ? { last_error: w.last_error } : {}), ...(w.notification ? { notification: w.notification.status } : {}) });

export async function createWatchTool(args, env) {
  const chrome = requireChrome(env);
  const w = normalizeWatchArgs(args);
  await ensureHostPermission(checkFetchUrl(w.url), env);
  const first = await fetchJsonData(w.url, env);
  const value = selectJson(first.data, w.json_path);
  const metNow = w.condition === 'changes' ? false : conditionMet(w.condition, value, w.threshold);
  const now = new Date((env.now ?? Date.now)()).toISOString();
  const watch = { id: newId(env), ...w, created_at: now, last_value: value, last_checked: now, failures: 0, status: 'active' };
  if (metNow) {
    watch.notification = await notify(watch, value, env);
    watch.status = 'triggered';
    watch.triggered_at = now;
  }
  await saveWatches(chrome, [...(await loadWatches(chrome)), watch]);
  if (!metNow) await chrome.alarms.create(`${ALARM_PREFIX}${watch.id}`, { periodInMinutes: watch.interval_minutes });
  return {
    ...publicView(watch),
    current_value: value,
    condition_met_now: metNow,
    ...(metNow ? { notification: watch.notification.status } : {}),
    message: metNow
      ? `The condition is already met (${JSON.stringify(value)} is ${describeCondition(watch)}), so the watch is finished. ${describeNotification(watch.notification)}`
      : `Watching every ${watch.interval_minutes} min. Current value: ${JSON.stringify(value)}. A notification will be sent once when it ${describeCondition(watch)}.`,
  };
}

export async function listWatchesTool(_args, env) {
  const chrome = requireChrome(env);
  const list = await loadWatches(chrome);
  return { count: list.length, active: list.filter((w) => w.status === 'active').length, watches: list.map(publicView) };
}

export async function cancelWatchTool({ id }, env) {
  const chrome = requireChrome(env);
  const list = await loadWatches(chrome);
  const w = list.find((x) => x.id === id);
  if (!w) throw toolError(`No watch with id "${id}".`, { hint: list.length ? `Existing ids: ${list.map((x) => x.id).join(', ')}. Call list_watches to see them.` : 'There are no watches. Call list_watches to check.' });
  await chrome.alarms.clear(`${ALARM_PREFIX}${id}`);
  const updated = await updateWatch(chrome, id, { status: 'cancelled', cancelled_at: new Date((env.now ?? Date.now)()).toISOString() });
  return { ...publicView(updated), message: `Watch "${updated.label}" is cancelled.` };
}
