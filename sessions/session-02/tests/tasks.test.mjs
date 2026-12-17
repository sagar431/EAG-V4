// The expected answer of every baseline task is proven by running DevKit's own tool, not typed by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AGENT_TOOL_MAP } from '../../session-01/src/lib/agent-tools.js';
import { runAgent } from '../../session-01/src/lib/agent.js';
import { passes, getField, scoreRun } from '../bench/score.mjs';
import { mockModelFor } from '../bench/mock.mjs';

const { tasks } = JSON.parse(readFileSync(new URL('../tasks/baseline.json', import.meta.url), 'utf8'));

test('task set has 20 tasks with unique ids and known tools', () => {
  assert.equal(tasks.length, 20);
  assert.equal(new Set(tasks.map((t) => t.id)).size, 20);
  for (const t of tasks) for (const name of [...t.expect_tools, t.truth.tool]) assert.ok(AGENT_TOOL_MAP.has(name), `${t.id}: ${name}`);
});

for (const t of tasks) {
  test(`ground truth: ${t.id}`, async () => {
    const out = await AGENT_TOOL_MAP.get(t.truth.tool).run(t.truth.args);
    const value = getField(out, t.truth.field);
    if ('equals' in t.truth) assert.deepEqual(value, t.truth.equals);
    else assert.ok(passes(t.check, value), `${t.id}: DevKit returned ${JSON.stringify(value)}`);
  });
}

test('checks tolerate harmless formatting but reject wrong answers', () => {
  assert.ok(passes({ kind: 'equals', value: '1022', numeric: true }, '1,022'));
  assert.ok(passes({ kind: 'equals', value: 'invalid', ci: true }, 'Invalid.'));
  assert.ok(passes({ kind: 'equals', value: 'user_42' }, '"user_42"'));
  assert.ok(!passes({ kind: 'equals', value: 'user_42' }, 'user 42'));
  assert.ok(!passes({ kind: 'all', checks: [{ kind: 'contains', value: 'Dune' }, { kind: 'not_contains', value: 'Emma' }] }, 'Dune, Emma'));
});

test('a mocked end-to-end run of all tasks scores 20/20, including two retried answers', async () => {
  const misbehave = (t) => ({ t03: 'fence', t09: 'missing' })[t.id.slice(0, 3)] ?? null;
  const scores = [];
  for (const t of tasks) scores.push(scoreRun(t, await runAgent({ prompt: t.prompt, apiKey: 'k', model: 'google/gemini-3.1-flash-lite', fetch: mockModelFor(t, { misbehave }).fetch })));
  assert.deepEqual(scores.filter((s) => !s.success).map((s) => `${s.id}: ${s.error ?? s.result}`), []);
  assert.equal(scores.filter((s) => s.validFirst).length, 18);
  assert.equal(scores.filter((s) => s.retried).length, 2);
  assert.ok(scores.every((s) => s.routeOk === true));
});
