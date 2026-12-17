// Agent-loop edge cases, all with mocks (no network, no API key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAgent, FINAL_NUDGE, REPEAT_REMINDER, callSignature, isDeterministic, serializeToolOutput } from '../../session-01/src/lib/agent.js';
import { AGENT_TOOL_MAP } from '../../session-01/src/lib/agent-tools.js';
import { scriptedFetch, toolCallChunks, contentChunks } from '../bench/mock.mjs';
import { forcedToolGemini } from './repro-loop.mjs';

const MODEL = 'google/gemini-3.1-flash-lite';
const answer = (result, tools = []) => ({ chunks: contentChunks(JSON.stringify({ answer: `Result: ${result}`, result, tools_used: tools })) });
const tool = (name, args, id) => ({ chunks: toolCallChunks(name, args, { id }) });
/** One assistant turn with several tool calls. */
const tools = (...calls) => ({
  chunks: [
    ...calls.map((c, i) => ({ provider: 'Google', choices: [{ index: 0, delta: { tool_calls: [{ index: i, id: c.id ?? `c${i}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }] } }] })),
    { provider: 'Google', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 100, completion_tokens: 10 } },
  ],
});
const lastUser = (body) => body.messages.filter((m) => m.role === 'user').at(-1).content;
const toolMsgs = (body) => body.messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content));

test('regression: Gemini that loops when tools + response_format are combined now answers', async () => {
  const { fetch, calls } = forcedToolGemini();
  const run = await runAgent({ prompt: 'Convert Unix timestamp 1700000000 to UTC ISO 8601', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true, run.error);
  assert.equal(run.final.result, '2023-11-14T22:13:20Z');
  assert.equal(calls.length, 2);
  assert.equal(run.toolCalls.length, 1);
  assert.ok(calls.every((c) => !(c.body.tool_choice !== 'none' && c.body.response_format)), 'never tools-auto + response_format together');
});

test('no-tool prompt: one call, answered directly, no forced answer mode', async () => {
  const { fetch, calls } = scriptedFetch([answer('hello')]);
  const run = await runAgent({ prompt: 'Say hello', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(run.toolCalls.length, 0);
  assert.equal(run.forcedAnswer, false);
  assert.equal(calls[0].body.tool_choice, 'auto');
  assert.equal(calls[0].body.response_format, undefined);
});

test('several distinct tool calls in one turn all run, no repeat detected', async () => {
  const { fetch, calls } = scriptedFetch([
    tools({ name: 'base64_encode', args: { text: 'hi' } }, { name: 'hash_text', args: { text: 'hi', algorithm: 'SHA-256' } }, { name: 'subnet_info', args: { cidr: '10.0.0.0/30' } }),
    answer('done', ['base64_encode', 'hash_text', 'subnet_info']),
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.deepEqual(run.toolCalls.map((t) => [t.name, t.ok]), [['base64_encode', true], ['hash_text', true], ['subnet_info', true]]);
  assert.equal(run.repeatedCalls, 0);
  const results = toolMsgs(calls[1].body);
  assert.equal(results.length, 3);
  assert.equal(results[0].base64, 'aGk=');
  assert.equal(results[2].usable_hosts, 2);
  assert.equal(calls[1].body.tool_choice, 'auto', 'still in the tool phase');
});

test('multi-step chain across turns (JWT → timestamp) is not mistaken for a loop', async () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjQxMDI0NDQ4MDB9.x';
  const { fetch, calls } = scriptedFetch([
    tool('jwt_decode', { token: jwt }, 'a'),
    tool('timestamp_convert', { value: '4102444800' }, 'b'),
    answer('2100-01-01T00:00:00Z', ['jwt_decode', 'timestamp_convert']),
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.deepEqual(run.toolCalls.map((t) => t.name), ['jwt_decode', 'timestamp_convert']);
  assert.equal(run.forcedAnswer, false);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.body.tool_choice === 'auto'));
});

test('the same deterministic call twice in ONE turn is not a repeat', async () => {
  const args = { text: 'same' };
  const { fetch } = scriptedFetch([tools({ name: 'base64_encode', args }, { name: 'base64_encode', args, id: 'c9' }), answer('c2FtZQ==')]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(run.repeatedCalls, 0);
  assert.equal(run.forcedAnswer, false);
});

test('a repeated deterministic call is re-executed (not cached); one stuck turn only gets a reminder', async () => {
  let executions = 0;
  const counting = { ...AGENT_TOOL_MAP.get('base64_encode'), run: (a) => { executions++; return AGENT_TOOL_MAP.get('base64_encode').run(a); } };
  const { fetch, calls } = scriptedFetch([
    tool('base64_encode', { text: 'hi' }, 'a'),
    tool('base64_encode', { text: 'hi' }, 'b'),
    answer('aGk=', ['base64_encode']),
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, tools: [counting] });
  assert.equal(run.ok, true);
  assert.equal(executions, 2, 'the repeat ran the tool again');
  assert.equal(run.repeatedCalls, 1);
  assert.equal(run.forcedAnswer, false, 'one stuck turn is not yet a loop');
  assert.equal(calls[2].body.tool_choice, 'auto');
  assert.equal(lastUser(calls[2].body), REPEAT_REMINDER);
  assert.deepEqual(toolMsgs(calls[2].body).at(-1), { base64: 'aGk=' }, 'the real result is returned unchanged');
});

test('a real loop (A, A, A) is stopped after two stuck turns in a row', async () => {
  const { fetch, calls } = scriptedFetch((i, body) => (body.tool_choice === 'none' ? answer('aGk=') : tool('base64_encode', { text: 'hi' }, `c${i}`)));
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true, run.error);
  assert.equal(run.forcedAnswer, true);
  assert.equal(run.toolCalls.length, 3);
  assert.equal(calls.length, 4, 'A, A (reminder), A (forced), answer');
  assert.equal(calls[3].body.tool_choice, 'none');
  assert.equal(calls[3].body.response_format.json_schema.strict, true);
  assert.equal(lastUser(calls[3].body), FINAL_NUDGE);
});

test('an alternating loop (A, B, A, B) is also stopped', async () => {
  const seq = [['base64_encode', { text: 'hi' }], ['hash_text', { text: 'hi', algorithm: 'SHA-1' }]];
  const { fetch, calls } = scriptedFetch((i, body) => (body.tool_choice === 'none' ? answer('done') : tool(...seq[i % 2], `c${i}`)));
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true, run.error);
  assert.equal(run.forcedAnswer, true);
  assert.deepEqual(run.toolCalls.map((t) => t.name), ['base64_encode', 'hash_text', 'base64_encode', 'hash_text']);
  assert.equal(calls.length, 5);
});

test('nonconsecutive A, B, A, C still reaches the needed tool C', async () => {
  const { fetch, calls } = scriptedFetch([
    tool('base64_encode', { text: 'hi' }, 'a'),
    tool('url_encode', { text: 'a b' }, 'b'),
    tool('base64_encode', { text: 'hi' }, 'c'),
    tool('subnet_info', { cidr: '10.0.0.0/30' }, 'd'),
    answer('2', ['base64_encode', 'url_encode', 'subnet_info']),
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true, run.error);
  assert.equal(run.forcedAnswer, false);
  assert.deepEqual(run.toolCalls.map((t) => t.name), ['base64_encode', 'url_encode', 'base64_encode', 'subnet_info']);
  assert.ok(calls.slice(0, 5).every((c) => c.body.tool_choice === 'auto'));
  assert.equal(lastUser(calls[3].body), REPEAT_REMINDER, 'the repeat got a reminder, not a forced stop');
  assert.equal(calls[4].body.messages.at(-1).role, 'tool', 'no new reminder after the progress turn');
  assert.equal(calls[4].body.messages.filter((m) => m.content === REPEAT_REMINDER).length, 1);
});

test('a batch with a repeat and a new call counts as progress', async () => {
  const { fetch, calls } = scriptedFetch([
    tool('base64_encode', { text: 'hi' }, 'a'),
    tools({ name: 'base64_encode', args: { text: 'hi' }, id: 'b1' }, { name: 'hash_text', args: { text: 'hi', algorithm: 'SHA-256' }, id: 'b2' }),
    tools({ name: 'base64_encode', args: { text: 'hi' }, id: 'c1' }, { name: 'subnet_info', args: { cidr: '10.0.0.0/30' }, id: 'c2' }),
    answer('ok'),
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(run.repeatedCalls, 2);
  assert.equal(run.forcedAnswer, false);
  assert.ok(calls.every((c) => c.body.tool_choice === 'auto'));
  assert.ok(calls.every((c) => c.body.messages.every((m) => m.content !== REPEAT_REMINDER)), 'no reminder when the turn made progress');
});

test('argument key order does not hide a repeat', () => {
  assert.equal(callSignature('t', { b: 1, a: { y: 2, x: 1 } }), callSignature('t', { a: { x: 1, y: 2 }, b: 1 }));
  assert.notEqual(callSignature('t', { a: 1 }), callSignature('t', { a: 2 }));
});

test('non-deterministic tools may repeat legitimately: uuid_generate twice gives two different results', async () => {
  const { fetch, calls } = scriptedFetch([
    tool('uuid_generate', { version: 'v4' }, 'a'),
    tool('uuid_generate', { version: 'v4' }, 'b'),
    answer('two ids', ['uuid_generate']),
  ]);
  const run = await runAgent({ prompt: 'Give me two UUIDs, one call each', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(run.repeatedCalls, 0);
  assert.equal(run.forcedAnswer, false);
  const [first, second] = toolMsgs(calls[2].body);
  assert.notEqual(first.uuids[0], second.uuids[0]);
  assert.equal(calls[2].body.tool_choice, 'auto');
});

test('time-relative arguments ("now") are never treated as repeats', async () => {
  assert.equal(isDeterministic(AGENT_TOOL_MAP.get('timestamp_convert'), { value: 'now' }), false);
  assert.equal(isDeterministic(AGENT_TOOL_MAP.get('timestamp_convert'), { value: '1700000000' }), true);
  assert.equal(isDeterministic(AGENT_TOOL_MAP.get('date_difference'), { from: '2024-01-01', to: 'today' }), false);
  assert.equal(isDeterministic(AGENT_TOOL_MAP.get('cron_explain'), { expression: '* * * * *' }), false);
  assert.equal(isDeterministic(AGENT_TOOL_MAP.get('jwt_decode'), { token: 'x' }), false);
  assert.equal(isDeterministic(undefined, {}), false, 'unknown tools default to non-deterministic');
  const { fetch } = scriptedFetch([tool('timestamp_convert', { value: 'now' }, 'a'), tool('timestamp_convert', { value: 'now' }, 'b'), answer('now')]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(run.forcedAnswer, false);
});

test('a failed tool call can be retried with the same arguments without tripping the guard', async () => {
  const { fetch } = scriptedFetch([tool('base64_decode', { text: '***' }, 'a'), tool('base64_decode', { text: '***' }, 'b'), answer('could not decode')]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.toolCalls.every((t) => !t.ok), true);
  assert.equal(run.repeatedCalls, 0);
});

test('a model that never stops calling tools gets one forced final-answer call on the last step', async () => {
  const { fetch, calls } = scriptedFetch((i, body) => (body.tool_choice === 'none' ? answer('stopped') : tool('uuid_generate', { version: 'v4' }, `c${i}`)));
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, maxSteps: 4 });
  assert.equal(run.ok, true, run.error);
  assert.equal(calls.length, 4);
  assert.equal(calls[3].body.tool_choice, 'none');
  assert.equal(lastUser(calls[3].body), FINAL_NUDGE);
});

test('calling a tool in answer mode counts as invalid; retry once, then fail', async () => {
  const { fetch, calls } = scriptedFetch((i) => tool('base64_encode', { text: 'hi' }, `c${i}`));
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, false);
  assert.equal(run.attempts.length, 2);
  assert.equal(run.attempts[0].stage, 'tool_call');
  assert.match(run.error, /still invalid after 1 retry/);
  assert.equal(calls.length, 5, '3 tool turns, 1 forced answer, 1 retry');
});

test('an invalid first answer is retried with tools off and the strict schema on', async () => {
  const { fetch, calls } = scriptedFetch([{ chunks: contentChunks('The answer is 4') }, answer('4')]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(run.retried, true);
  assert.equal(calls[1].body.tool_choice, 'none');
  assert.equal(calls[1].body.response_format.json_schema.name, 'devkit_answer');
  assert.match(lastUser(calls[1].body), /rejected/);
  assert.equal(calls[1].body.messages.at(-2).content, 'The answer is 4', 'the rejected reply is kept so the model can fix it');
});

test('tool outputs of any shape reach the model unchanged', async () => {
  const shapes = [
    ['array', [1, 'two', { three: 3 }]],
    ['string', 'plain text'],
    ['number', 42],
    ['boolean', false],
    ['null', null],
    ['object with its own note', { value: 1, note: 'the tool\'s own note' }],
  ];
  for (const [label, value] of shapes) {
    const custom = { name: 'shape_tool', description: 'returns a fixed shape', parameters: { type: 'object', properties: {}, required: [] }, deterministic: true, run: () => value };
    const { fetch, calls } = scriptedFetch((i, body) => (body.tool_choice === 'none' ? answer('ok') : body.messages.some((m) => m.role === 'tool') && i >= 3 ? answer('ok') : tool('shape_tool', {}, `c${i}`)));
    const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, tools: [custom] });
    assert.equal(run.ok, true, `${label}: ${run.error}`);
    for (const msg of calls.at(-1).body.messages.filter((m) => m.role === 'tool')) assert.deepEqual(JSON.parse(msg.content), value, `${label} (including repeated calls)`);
  }
});

test('undefined, BigInt and function results serialize safely', async () => {
  assert.equal(serializeToolOutput(undefined), 'null');
  assert.equal(serializeToolOutput(() => 1), 'null');
  assert.equal(serializeToolOutput({ big: 12345678901234567890n }), '{"big":"12345678901234567890"}');
  assert.equal(serializeToolOutput([undefined]), '[null]');
  const custom = { name: 'void_tool', description: 'returns nothing', parameters: { type: 'object', properties: {}, required: [] }, run: () => undefined };
  const { fetch, calls } = scriptedFetch([tool('void_tool', {}, 'a'), answer('ok')]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, tools: [custom] });
  assert.equal(run.ok, true);
  assert.equal(calls[1].body.messages.find((m) => m.role === 'tool').content, 'null');
});

test('the UI event carries the original output too', async () => {
  const value = ['a', 'b'];
  const custom = { name: 'arr', description: 'array', parameters: { type: 'object', properties: {}, required: [] }, deterministic: true, run: () => value };
  const events = [];
  const { fetch } = scriptedFetch([tool('arr', {}, 'a'), tool('arr', {}, 'b'), answer('ok')]);
  await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, tools: [custom], onEvent: (e) => e.type === 'tool_result' && events.push(e) });
  assert.deepEqual(events.map((e) => [e.output, e.repeated]), [[value, false], [value, true]]);
});

test('repeat wording describes the repeated call and makes no claim about the result', () => {
  assert.match(REPEAT_REMINDER, /repeated earlier deterministic calls with the same tool and arguments/);
  assert.doesNotMatch(REPEAT_REMINDER, /unchanged|same result|identical|is the same/i);
});
