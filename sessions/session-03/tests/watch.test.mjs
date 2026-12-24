// Watches: create_watch / list_watches / cancel_watch and background checks, mock-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executeToolCall } from '../extension/src/lib/agent.js';
import { AGENT_TOOL_MAP } from '../extension/src/lib/agent-tools.js';
import { parseNumber, conditionMet, checkWatch, loadWatches, MAX_FAILURES, showNotification } from '../extension/src/lib/watch.js';
import { mockChrome, routeFetch } from './helpers/chrome.mjs';

const GH = 'https://api.github.com/repos/sagar431/EAG-V4';
const BTC = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=inr';
const call = (name, args, env) => executeToolCall({ function: { name, arguments: JSON.stringify(args) } }, AGENT_TOOL_MAP, env);

function setup(routes, granted = ['https://api.github.com/*', 'https://api.coingecko.com/*']) {
  const c = mockChrome({ granted });
  const f = routeFetch(routes);
  let t = Date.parse('2026-12-24T10:00:00Z');
  return { env: { fetch: f.fetch, chrome: c.chrome, now: () => (t += 1000) }, ...c, requests: f.requests };
}

test('parseNumber handles currency, Indian grouping and spaces', () => {
  assert.equal(parseNumber('₹4,50,000'), 450000);
  assert.equal(parseNumber('$1,234.5'), 1234.5);
  assert.equal(parseNumber('12 345'), 12345);
  assert.equal(parseNumber('INR 99'), 99);
  assert.equal(parseNumber(7), 7);
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber(null)));
});

test('conditionMet for above, below, equals and changes', () => {
  assert.equal(conditionMet('above', 11, 10), true);
  assert.equal(conditionMet('above', 10, 10), false);
  assert.equal(conditionMet('below', '₹4,50,000', 500000), true);
  assert.equal(conditionMet('equals', '10', 10), true);
  assert.equal(conditionMet('equals', 'open', 'open'), true);
  assert.equal(conditionMet('changes', 5, null, undefined), false);
  assert.equal(conditionMet('changes', 5, null, 5), false);
  assert.equal(conditionMet('changes', 6, null, 5), true);
  assert.throws(() => conditionMet('above', 'n/a', 10), /not a number/);
});

test('create_watch stores the watch, checks once and schedules the alarm', async () => {
  const { env, store, calls } = setup({ [GH]: { stargazers_count: 7 } });
  const r = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 9, interval_minutes: 10, label: 'EAG-V4 stars' }, env);
  assert.equal(r.ok, true, JSON.stringify(r.output));
  assert.equal(r.output.current_value, 7);
  assert.equal(r.output.condition_met_now, false);
  assert.equal(r.output.status, 'active');
  assert.match(r.output.message, /every 10 min/);
  assert.equal(store.watches.length, 1);
  assert.equal(store.watches[0].last_value, 7);
  assert.deepEqual(calls.alarmsCreated, [{ name: `watch:${r.output.id}`, periodInMinutes: 10 }]);
  assert.equal(calls.notifications.length, 0);
});

test('create_watch that is already met notifies once and does not schedule an alarm', async () => {
  const { env, store, calls } = setup({ [BTC]: { bitcoin: { inr: 4400000 } } });
  const r = await call('create_watch', { url: BTC, json_path: '$.bitcoin.inr', condition: 'below', threshold: 5000000, label: 'BTC below 50L' }, env);
  assert.equal(r.output.condition_met_now, true);
  assert.equal(r.output.status, 'triggered');
  assert.equal(calls.notifications.length, 1);
  assert.equal(calls.notifications[0].title, 'DevKit: BTC below 50L');
  assert.match(calls.notifications[0].message, /4400000 \(below 5000000\)/);
  assert.equal(calls.notifications[0].iconUrl, 'icons/icon-128.png');
  assert.equal(calls.alarmsCreated.length, 0);
  assert.equal(store.watches[0].status, 'triggered');
});

test('background check updates the value, then triggers once on crossing', async () => {
  let stars = 7;
  const { env, calls } = setup({ [GH]: () => ({ stargazers_count: stars }) });
  const { output } = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 9, label: 'stars' }, env);
  stars = 8;
  assert.deepEqual(await checkWatch(output.id, env), { status: 'active', value: 8 });
  assert.equal((await loadWatches(env.chrome))[0].last_value, 8);
  stars = 10;
  assert.deepEqual(await checkWatch(output.id, env), { status: 'triggered', value: 10, notification: 'sent' });
  assert.equal(calls.notifications.length, 1);
  assert.ok(calls.alarmsCleared.includes(`watch:${output.id}`));
  assert.deepEqual(await checkWatch(output.id, env), { status: 'triggered' }, 'a triggered watch does not fire again');
  assert.equal(calls.notifications.length, 1);
});

test('"changes" triggers when the value differs from the last check', async () => {
  let v = 'v1';
  const { env, calls } = setup({ [GH]: () => ({ release: v }) });
  const { output } = await call('create_watch', { url: GH, json_path: '$.release', condition: 'changes', label: 'release' }, env);
  assert.equal(output.condition_met_now, false);
  assert.equal((await checkWatch(output.id, env)).status, 'active');
  v = 'v2';
  assert.equal((await checkWatch(output.id, env)).status, 'triggered');
  assert.match(calls.notifications[0].message, /changed from "v1" to "v2"/);
});

test('three failures in a row mark the watch as error and stop it', async () => {
  let fail = false;
  const { env, calls } = setup({ [GH]: () => (fail ? { status: 503, body: 'down' } : { stargazers_count: 1 }) });
  const { output } = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 5, label: 's' }, env);
  fail = true;
  for (let i = 1; i < MAX_FAILURES; i++) assert.equal((await checkWatch(output.id, env)).status, 'active');
  const last = await checkWatch(output.id, env);
  assert.equal(last.status, 'error');
  assert.match(last.error, /HTTP 503/);
  const w = (await loadWatches(env.chrome))[0];
  assert.equal(w.status, 'error');
  assert.equal(w.failures, 3);
  assert.ok(calls.alarmsCleared.includes(`watch:${output.id}`));
});

test('a single failure followed by success resets the failure count', async () => {
  let fail = false;
  const { env } = setup({ [GH]: () => (fail ? { status: 500, body: 'x' } : { stargazers_count: 1 }) });
  const { output } = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 5, label: 's' }, env);
  fail = true; await checkWatch(output.id, env);
  fail = false; await checkWatch(output.id, env);
  assert.equal((await loadWatches(env.chrome))[0].failures, 0);
});

test('a revoked permission stops the watch at the next check', async () => {
  const { env, calls } = setup({ [GH]: { stargazers_count: 1 } });
  const { output } = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 5, label: 's' }, env);
  env.chrome.permissions.contains = async () => false;
  const r = await checkWatch(output.id, env);
  assert.equal(r.status, 'error');
  assert.match(r.error, /permission/);
  assert.equal(calls.notifications.length, 0);
});

test('create_watch without permission returns needs_permission and stores nothing', async () => {
  const { env, store, requests } = setup({ [GH]: { stargazers_count: 1 } }, []);
  const r = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 5, label: 's' }, env);
  assert.equal(r.output.code, 'needs_permission');
  assert.equal(r.output.origin, 'https://api.github.com/*');
  assert.equal(store.watches, undefined);
  assert.equal(requests.length, 0);
});

test('create_watch validation errors are actionable', async () => {
  const { env } = setup({ [GH]: { stargazers_count: 1 } });
  const base = { url: GH, json_path: '$.stargazers_count', label: 's' };
  const noThreshold = await call('create_watch', { ...base, condition: 'above' }, env);
  assert.match(noThreshold.output.error, /threshold is required when condition is "above"/);
  assert.match(noThreshold.output.hint, /threshold: 10/);
  assert.match((await call('create_watch', { ...base, json_path: 'stars', condition: 'changes' }, env)).output.hint, /fetch_json/);
  const badCond = await call('create_watch', { ...base, condition: 'rises' }, env);
  assert.equal(badCond.output.error, 'Invalid arguments for create_watch');
  assert.match(badCond.output.details[0], /must be one of/);
  assert.match(badCond.output.expected, /condition: "above" \| "below" \| "equals" \| "changes" \(required\)/);
  assert.match((await call('create_watch', { ...base, condition: 'above', threshold: 1, interval_minutes: 5000 }, env)).output.details[0], /≤ 1440/);
  const notNum = await call('create_watch', { url: GH, json_path: '$.name', condition: 'above', threshold: 1, label: 'x' }, { ...env, fetch: routeFetch({ [GH]: { name: 'repo' } }).fetch });
  assert.match(notNum.output.error, /not a number/);
});

test('list_watches and cancel_watch', async () => {
  const { env, calls } = setup({ [GH]: { stargazers_count: 1 } });
  const a = (await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 5, label: 'A' }, env)).output;
  await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 9, label: 'B' }, env);
  const list = (await call('list_watches', {}, env)).output;
  assert.equal(list.count, 2);
  assert.equal(list.active, 2);
  assert.deepEqual(list.watches.map((w) => [w.label, w.condition, w.last_value]), [['A', 'above 5', 1], ['B', 'above 9', 1]]);
  const c = await call('cancel_watch', { id: a.id }, env);
  assert.equal(c.output.status, 'cancelled');
  assert.ok(calls.alarmsCleared.includes(`watch:${a.id}`));
  assert.equal((await call('list_watches', {}, env)).output.active, 1);
  const missing = await call('cancel_watch', { id: 'nope' }, env);
  assert.match(missing.output.error, /No watch with id "nope"/);
  assert.match(missing.output.hint, new RegExp(a.id));
  assert.equal((await checkWatch(a.id, env)).status, 'cancelled');
});

test('watch tools outside the extension explain where they work', async () => {
  assert.match((await call('list_watches', {}, { fetch: () => {} })).output.error, /only work inside the DevKit Chrome extension/);
});

const TODO = 'https://jsonplaceholder.typicode.com/todos/42';
const todoArgs = { url: TODO, json_path: '$.id', condition: 'above', threshold: 0, label: 'todo 42' };

test('live-test scenario ($.id above 0): Chrome accepts the notification and the reply does not overclaim', async () => {
  const c = mockChrome({ granted: ['https://jsonplaceholder.typicode.com/*'] });
  c.chrome.notifications.getPermissionLevel = async () => 'granted';
  const env = { chrome: c.chrome, fetch: routeFetch({ [TODO]: { id: 42, title: 'x' } }).fetch };
  const r = await call('create_watch', todoArgs, env);
  assert.equal(r.output.status, 'triggered');
  assert.equal(r.output.current_value, 42);
  assert.equal(r.output.notification, 'sent');
  assert.match(r.output.message, /Chrome accepted the notification/);
  assert.match(r.output.message, /System Settings → Notifications → Google Chrome/);
  assert.doesNotMatch(r.output.message, /A notification was sent/);
  assert.equal(c.calls.notifications.length, 1);
  assert.equal(c.calls.notifications[0].requireInteraction, true, 'stays until dismissed so it is not missed');
  assert.equal(c.store.watches[0].notification.status, 'sent');
});

test('notifications turned off in Chrome are reported, not claimed as sent', async () => {
  const c = mockChrome({ granted: ['https://jsonplaceholder.typicode.com/*'] });
  c.chrome.notifications.getPermissionLevel = async () => 'denied';
  const env = { chrome: c.chrome, fetch: routeFetch({ [TODO]: { id: 42 } }).fetch };
  const r = await call('create_watch', todoArgs, env);
  assert.equal(r.output.notification, 'blocked');
  assert.match(r.output.message, /No notification was shown: Notifications for DevKit Agent are turned off in Chrome/);
  assert.equal(c.calls.notifications.length, 0);
  assert.equal(r.output.status, 'triggered', 'the watch result is still recorded');
});

test('a rejected notification does not break the watch and is reported', async () => {
  const c = mockChrome({ granted: ['https://api.github.com/*'] });
  c.chrome.notifications.create = async () => { throw new Error('Unable to download all specified images.'); };
  let stars = 1;
  const env = { chrome: c.chrome, fetch: routeFetch({ [GH]: () => ({ stargazers_count: stars }) }).fetch };
  const { output } = await call('create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 5, label: 's' }, env);
  stars = 9;
  const r = await checkWatch(output.id, env);
  assert.deepEqual(r, { status: 'triggered', value: 9, notification: 'error' });
  const w = (await loadWatches(c.chrome))[0];
  assert.equal(w.notification.status, 'error');
  assert.match(w.notification.reason, /Unable to download/);
  assert.equal((await call('list_watches', {}, env)).output.watches[0].notification, 'error');
});

test('showNotification outside the extension is "unavailable"', async () => {
  assert.equal((await showNotification('t', 'a', 'b', {})).status, 'unavailable');
  const c = mockChrome();
  assert.equal((await showNotification('t', 'a', 'b', { chrome: c.chrome })).status, 'sent');
});
