// Agent loop, tool env and error messages, mock-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAgent, executeToolCall, describeArgs, REPEAT_REMINDER, FINAL_NUDGE, SYSTEM_PROMPT } from '../extension/src/lib/agent.js';
import { AGENT_TOOLS, AGENT_TOOL_MAP } from '../extension/src/lib/agent-tools.js';
import { toolError } from '../extension/src/lib/web-tools.js';
import { scriptedFetch, toolCallChunks, contentChunks } from './helpers/mock.mjs';
import { mockChrome, routeFetch } from './helpers/chrome.mjs';

const MODEL = 'google/gemini-3.1-flash-lite';
const answer = (result, tools = []) => ({ chunks: contentChunks(JSON.stringify({ answer: `Result: ${result}`, result, tools_used: tools })) });
const tool = (name, args, id, thought = '') => ({
  chunks: [
    ...(thought ? [{ provider: 'Google', choices: [{ index: 0, delta: { content: thought } }] }] : []),
    ...toolCallChunks(name, args, { id }),
  ],
});
const toolMsgs = (body) => body.messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content));
const lastUser = (body) => body.messages.filter((m) => m.role === 'user').at(-1).content;

test('the system prompt asks for a Thought line and mentions the web tools', () => {
  assert.match(SYSTEM_PROMPT, /"Thought:"/);
  for (const t of ['read_current_page', 'fetch_json', 'create_watch']) assert.match(SYSTEM_PROMPT, new RegExp(t));
});

test('32 tools, unique names, each with an example that validates against its schema', async () => {
  const { validate } = await import('../extension/src/lib/schema.js');
  assert.equal(AGENT_TOOLS.length, 32);
  assert.equal(new Set(AGENT_TOOLS.map((t) => t.name)).size, 32);
  for (const t of AGENT_TOOLS) {
    assert.ok(t.example, `${t.name} has an example`);
    assert.deepEqual(validate(t.parameters, t.example), [], `${t.name} example is valid`);
  }
});

test('env reaches tool.run, defaults are used when none is given', async () => {
  let got;
  const t = { name: 'probe', description: 'd', parameters: { type: 'object', properties: {}, required: [] }, run: (args, env) => { got = env; return { ok: 1 }; } };
  const fakeFetch = () => {};
  await executeToolCall({ function: { name: 'probe', arguments: '{}' } }, new Map([['probe', t]]), { fetch: fakeFetch, chrome: 'C', now: () => 5 });
  assert.equal(got.fetch, fakeFetch);
  assert.equal(got.chrome, 'C');
  await executeToolCall({ function: { name: 'probe', arguments: '{}' } }, new Map([['probe', t]]));
  assert.equal(typeof got.now, 'function');
  const { fetch } = scriptedFetch([tool('probe', {}, 'a'), answer('x')]);
  await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, tools: [t], env: { chrome: 'INJECTED' } });
  assert.equal(got.chrome, 'INJECTED');
  assert.equal(typeof got.fetch, 'function', 'env defaults are merged');
});

test('error messages: unknown tool lists names, bad JSON and bad args include expected + example, hints pass through', async () => {
  const unknown = await executeToolCall({ function: { name: 'nope', arguments: '{}' } }, AGENT_TOOL_MAP);
  assert.equal(unknown.output.error, 'Unknown tool "nope".');
  assert.match(unknown.output.hint, /fetch_json/);
  const badJson = await executeToolCall({ function: { name: 'hash_text', arguments: '{bad' } }, AGENT_TOOL_MAP);
  assert.equal(badJson.output.error, 'Tool arguments were not valid JSON.');
  assert.deepEqual(badJson.output.example, { text: 'abc', algorithm: 'SHA-256' });
  const badArgs = await executeToolCall({ function: { name: 'hash_text', arguments: '{"text":"a","algorithm":"MD5"}' } }, AGENT_TOOL_MAP);
  assert.equal(badArgs.output.error, 'Invalid arguments for hash_text');
  assert.match(badArgs.output.details[0], /must be one of/);
  assert.equal(badArgs.output.expected, 'text: string (required), algorithm: "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512" (required)');
  const thrower = { name: 'boom', description: 'd', parameters: { type: 'object', properties: {}, required: [] }, example: {}, run: () => { throw toolError('it broke', { hint: 'do this', code: 'x1', data: { extra: 2 } }); } };
  const t = await executeToolCall({ function: { name: 'boom', arguments: '{}' } }, new Map([['boom', thrower]]));
  assert.deepEqual(t.output, { error: 'boom failed: it broke', hint: 'do this', code: 'x1', extra: 2, example: {} });
  const plain = await executeToolCall({ function: { name: 'base64_decode', arguments: '{"text":"***"}' } }, AGENT_TOOL_MAP);
  assert.match(plain.output.error, /^base64_decode failed: /);
  assert.deepEqual(plain.output.example, { text: 'SGVsbG8=' });
});

test('describeArgs', () => {
  assert.equal(describeArgs({ type: 'object', properties: {}, required: [] }), 'no arguments ({})');
  assert.equal(describeArgs(AGENT_TOOL_MAP.get('read_current_page').parameters), 'what: "summary" | "selection" | "text" | "links" (required), max_chars?: integer');
});

test('Thought lines are emitted before the tool call; empty content emits no thought', async () => {
  const events = [];
  const { fetch } = scriptedFetch([
    tool('base64_encode', { text: 'hi' }, 'a', 'Thought: I need to encode the text.'),
    tool('hash_text', { text: 'hi', algorithm: 'SHA-1' }, 'b'),
    answer('ok'),
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, onEvent: (e) => events.push(e) });
  assert.equal(run.ok, true);
  const types = events.map((e) => e.type);
  assert.deepEqual(events.filter((e) => e.type === 'thought').map((e) => e.text), ['Thought: I need to encode the text.']);
  assert.ok(types.indexOf('thought') < types.indexOf('tool_call'));
  assert.equal(run.transcript[0].thought, 'Thought: I need to encode the text.');
  assert.equal(run.transcript[1].thought, '');
});

// ---------- Session 2 loop behaviour, ported ----------

test('regression: tools and response_format are never sent together; a single call answers', async () => {
  const final = JSON.stringify({ answer: 'It is 2023-11-14T22:13:20Z.', result: '2023-11-14T22:13:20Z', tools_used: ['timestamp_convert'] });
  const { fetch, calls } = scriptedFetch((i, body) => (body.tool_choice === 'none' || body.messages.some((m) => m.role === 'tool') && !body.response_format ? { chunks: contentChunks(final) } : tool('timestamp_convert', { value: '1700000000', time_zone: 'UTC' }, `c${i}`)));
  const run = await runAgent({ prompt: 'Convert 1700000000 to UTC', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true, run.error);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => !(c.body.tool_choice !== 'none' && c.body.response_format)));
});

test('A, B, A, C still reaches C; A, A, A is stopped', async () => {
  const s1 = scriptedFetch([tool('base64_encode', { text: 'hi' }, 'a'), tool('url_encode', { text: 'a b' }, 'b'), tool('base64_encode', { text: 'hi' }, 'c'), tool('subnet_info', { cidr: '10.0.0.0/30' }, 'd'), answer('2')]);
  const r1 = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch: s1.fetch });
  assert.equal(r1.ok, true);
  assert.equal(r1.forcedAnswer, false);
  assert.equal(lastUser(s1.calls[3].body), REPEAT_REMINDER);
  const s2 = scriptedFetch((i, body) => (body.tool_choice === 'none' ? answer('aGk=') : tool('base64_encode', { text: 'hi' }, `c${i}`)));
  const r2 = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch: s2.fetch });
  assert.equal(r2.ok, true);
  assert.equal(r2.forcedAnswer, true);
  assert.equal(lastUser(s2.calls[3].body), FINAL_NUDGE);
});

test('repeated live-data calls (fetch_json) never trip the repeat guard', async () => {
  const c = mockChrome({ granted: ['https://api.github.com/*'] });
  let stars = 1;
  const web = routeFetch({ 'https://api.github.com/': () => ({ stargazers_count: stars++ }) });
  const args = { url: 'https://api.github.com/repos/a/b', json_path: '$.stargazers_count' };
  const { fetch, calls } = scriptedFetch([tool('fetch_json', args, 'a'), tool('fetch_json', args, 'b'), tool('fetch_json', args, 'c'), answer('3')]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, env: { fetch: web.fetch, chrome: c.chrome } });
  assert.equal(run.ok, true);
  assert.equal(run.repeatedCalls, 0);
  assert.equal(run.forcedAnswer, false);
  assert.deepEqual(toolMsgs(calls[3].body).map((m) => m.value), [1, 2, 3], 'every call ran for real');
});

test('tool outputs of any shape reach the model unchanged', async () => {
  for (const value of [[1, 'two'], 'text', 42, false, null, { value: 1, note: 'own note' }]) {
    const t = { name: 'shape', description: 'd', parameters: { type: 'object', properties: {}, required: [] }, deterministic: true, run: () => value };
    const { fetch, calls } = scriptedFetch([tool('shape', {}, 'a'), tool('shape', {}, 'b'), answer('ok')]);
    await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, tools: [t] });
    for (const m of toolMsgs(calls[2].body)) assert.deepEqual(m, value);
  }
  assert.doesNotMatch(REPEAT_REMINDER, /unchanged|same result|identical/i);
});

test('needs_permission reaches the model with origin and hint, so it can explain it', async () => {
  const c = mockChrome({ granted: [] });
  const { fetch, calls } = scriptedFetch([tool('fetch_json', { url: 'https://api.github.com/repos/a/b' }, 'a'), answer('needs permission')]);
  const events = [];
  await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch, env: { chrome: c.chrome, fetch: () => { throw new Error('should not fetch'); } }, onEvent: (e) => events.push(e) });
  const out = toolMsgs(calls[1].body)[0];
  assert.equal(out.code, 'needs_permission');
  assert.equal(out.origin, 'https://api.github.com/*');
  assert.equal(events.find((e) => e.type === 'tool_result').output.code, 'needs_permission');
});
