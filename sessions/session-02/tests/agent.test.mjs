// Mock-only tests: no network, no API key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, checkJsonReply } from '../../session-01/src/lib/schema.js';
import { SSEParser, applyChunk, chatStream, buildBody, isVertexProvider, partialAnswer, estimateCost, VERTEX_ROUTING, VERTEX_MODELS, LLMError } from '../../session-01/src/lib/llm.js';
import { runAgent, ANSWER_SCHEMA, executeToolCall } from '../../session-01/src/lib/agent.js';
import { AGENT_TOOLS, AGENT_TOOL_MAP, toolDefinitions } from '../../session-01/src/lib/agent-tools.js';
import { scriptedFetch, contentChunks, toolCallChunks, sse, streamResponse } from '../bench/mock.mjs';

const MODEL = VERTEX_MODELS[0].id;
const good = (result = '1.5.0', tools = ['semver']) => JSON.stringify({ answer: `It is ${result}.`, result, tools_used: tools });

test('schema validator reports precise errors', () => {
  assert.deepEqual(validate(ANSWER_SCHEMA, { answer: 'a', result: 'b', tools_used: [] }), []);
  assert.deepEqual(validate(ANSWER_SCHEMA, { answer: 'a', tools_used: [] }), ['$: missing required property "result"']);
  assert.deepEqual(validate(ANSWER_SCHEMA, { answer: 'a', result: 5, tools_used: ['x', 2] }), ['$.result: expected string, got integer', '$.tools_used[1]: expected string, got integer']);
  assert.deepEqual(validate(ANSWER_SCHEMA, { answer: '', result: '', tools_used: [], extra: 1 }), ['$.answer: must be at least 1 characters', '$.extra: unexpected property']);
  assert.deepEqual(validate({ type: 'string', enum: ['a', 'b'] }, 'c'), ['$: must be one of "a", "b"']);
});

test('strict JSON reply check rejects fences, prose and bad shapes', () => {
  assert.equal(checkJsonReply(good(), ANSWER_SCHEMA).ok, true);
  const fenced = checkJsonReply('```json\n' + good() + '\n```', ANSWER_SCHEMA);
  assert.equal(fenced.stage, 'parse');
  assert.match(fenced.errors[0], /markdown code fences/);
  assert.match(checkJsonReply('Sure! ' + good(), ANSWER_SCHEMA).errors[0], /must start with "\{"/);
  assert.equal(checkJsonReply('', ANSWER_SCHEMA).errors[0], 'The reply was empty.');
  assert.equal(checkJsonReply('[]', ANSWER_SCHEMA).stage, 'schema');
});

test('SSE parser handles split lines, comments and [DONE]', () => {
  const p = new SSEParser();
  const text = sse([{ a: 1 }, ': keep-alive', { b: 2 }]);
  const events = [];
  for (let i = 0; i < text.length; i += 5) events.push(...p.push(text.slice(i, i + 5)));
  assert.deepEqual(events, [{ a: 1 }, { b: 2 }]);
  assert.equal(p.done, true);
  assert.throws(() => new SSEParser().push('data: {broken\n'), LLMError);
});

test('applyChunk merges streamed tool-call arguments and reasoning details', () => {
  const acc = { content: '', toolCalls: [], reasoningDetails: [], usage: null };
  for (const c of toolCallChunks('base64_decode', { text: 'aGk=' })) if (typeof c !== 'string') applyChunk(acc, c);
  assert.equal(acc.toolCalls[0].function.name, 'base64_decode');
  assert.deepEqual(JSON.parse(acc.toolCalls[0].function.arguments), { text: 'aGk=' });
  assert.equal(acc.reasoningDetails[0].data, 'sig-abc');
  assert.equal(acc.usage.prompt_tokens, 400);
  assert.throws(() => applyChunk(acc, { error: { message: 'boom', code: 502 } }), /boom/);
});

test('chatStream streams content deltas in order and reads usage and provider', async () => {
  const { fetch } = scriptedFetch([{ chunks: contentChunks(good(), { pieces: 6 }) }]);
  const deltas = [];
  const res = await chatStream({ apiKey: 'k', fetch, body: buildBody({ model: MODEL, messages: [] }), onDelta: (t) => deltas.push(t) });
  assert.ok(deltas.length >= 6, 'content arrives in several pieces');
  assert.equal(deltas.join(''), good());
  assert.equal(res.content, good());
  assert.equal(res.provider, 'Google');
  assert.equal(res.vertex, true);
  assert.equal(res.usage.completion_tokens, 30);
  assert.ok(res.ttftMs !== null);
});

test('requests are restricted to Vertex, allowed models only, and carry the key only in the header', async () => {
  const body = buildBody({ model: MODEL, messages: [{ role: 'user', content: 'hi' }] });
  assert.deepEqual(body.provider, { only: ['google-vertex'], allow_fallbacks: false, require_parameters: true });
  assert.equal(body.stream, true);
  assert.throws(() => buildBody({ model: 'openai/gpt-4o-mini', messages: [] }), /not an allowed Vertex Gemini model/);
  assert.throws(() => buildBody({ model: 'google/gemini-2.5-flash-lite', messages: [] }), /not an allowed/);
  assert.ok(Object.isFrozen(VERTEX_ROUTING));
  const { fetch, calls } = scriptedFetch([{ chunks: contentChunks(good()) }]);
  await runAgent({ prompt: 'x', apiKey: 'secret-key-123', model: MODEL, fetch });
  assert.equal(calls[0].headers.Authorization, 'Bearer secret-key-123');
  assert.equal(JSON.stringify(calls[0].body).includes('secret-key-123'), false, 'the key is never in the request body');
  assert.equal(calls[0].body.tools.length, AGENT_TOOLS.length);
  assert.equal(calls[0].body.tool_choice, 'auto');
  assert.equal(calls[0].body.response_format, undefined, 'tools and response_format are never sent together in the tool phase');
});

test('provider names: Vertex accepted, AI Studio rejected, missing is unknown', () => {
  assert.equal(isVertexProvider('Google'), true);
  assert.equal(isVertexProvider('Google Vertex'), true);
  assert.equal(isVertexProvider('Google AI Studio'), false);
  assert.equal(isVertexProvider('OpenAI'), false);
  assert.equal(isVertexProvider(undefined), null);
});

test('agent: tool call, then a valid JSON answer on the first try', async () => {
  const { fetch, calls } = scriptedFetch([
    { chunks: toolCallChunks('semver', { operation: 'bump', version: '1.4.2', other: 'minor' }) },
    { chunks: contentChunks(good('1.5.0')) },
  ]);
  const events = [];
  const run = await runAgent({ prompt: 'bump', apiKey: 'k', model: MODEL, fetch, onEvent: (e) => events.push(e.type) });
  assert.equal(run.ok, true);
  assert.equal(run.firstValid, true);
  assert.equal(run.retried, false);
  assert.deepEqual(run.final, JSON.parse(good('1.5.0')));
  assert.deepEqual(run.toolCalls, [{ name: 'semver', args: { operation: 'bump', version: '1.4.2', other: 'minor' }, ok: true }]);
  const toolMsg = calls[1].body.messages.find((m) => m.role === 'tool');
  assert.deepEqual(JSON.parse(toolMsg.content), { next: '1.5.0' }, 'DevKit computed the value, not the model');
  const assistant = calls[1].body.messages.find((m) => m.role === 'assistant');
  assert.equal(assistant.reasoning_details[0].data, 'sig-abc', 'Gemini thought signatures are passed back');
  assert.equal(run.routeOk, true);
  assert.equal(run.usage.prompt, 520);
  assert.ok(events.includes('tool_call') && events.includes('tool_result') && events.includes('delta') && events.includes('final'));
});

test('agent: invalid JSON is retried once with the error message, then accepted', async () => {
  const { fetch, calls } = scriptedFetch([
    { chunks: contentChunks('```json\n' + good() + '\n```') },
    { chunks: contentChunks(good()) },
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.equal(run.firstValid, false);
  assert.equal(run.retried, true);
  assert.equal(run.attempts.length, 2);
  const retry = calls[1].body.messages.at(-1);
  assert.equal(retry.role, 'user');
  assert.match(retry.content, /rejected/);
  assert.match(retry.content, /markdown code fences/);
});

test('agent: schema errors (missing field) are sent back in the retry', async () => {
  const { fetch, calls } = scriptedFetch([
    { chunks: contentChunks(JSON.stringify({ answer: 'x', tools_used: [] })) },
    { chunks: contentChunks(good()) },
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, true);
  assert.match(calls[1].body.messages.at(-1).content, /missing required property "result"/);
});

test('agent: still invalid after one retry fails without a third attempt', async () => {
  const { fetch, calls } = scriptedFetch([
    { chunks: contentChunks('Here you go: 1.5.0') },
    { chunks: contentChunks('{"answer": "1.5.0"}') },
    { chunks: contentChunks(good()) },
  ]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.ok, false);
  assert.equal(calls.length, 2, 'exactly one retry');
  assert.match(run.error, /still invalid after 1 retry/);
});

test('agent: bad tool arguments go back to the model instead of crashing', async () => {
  const r = await executeToolCall({ function: { name: 'hash_text', arguments: '{"text":"a","algorithm":"MD5"}' } }, AGENT_TOOL_MAP);
  assert.equal(r.ok, false);
  assert.match(r.output.details[0], /must be one of/);
  assert.equal((await executeToolCall({ function: { name: 'nope', arguments: '{}' } }, AGENT_TOOL_MAP)).output.error, 'Unknown tool "nope".');
  assert.equal((await executeToolCall({ function: { name: 'base64_decode', arguments: '{bad' } }, AGENT_TOOL_MAP)).output.error, 'Tool arguments were not valid JSON.');
});

test('agent: non-Vertex provider is flagged', async () => {
  const { fetch } = scriptedFetch([{ chunks: contentChunks(good(), { provider: 'Google AI Studio' }) }]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch });
  assert.equal(run.routeOk, false);
});

test('agent: HTTP errors are reported, rate limits are retried', async () => {
  const fail = scriptedFetch([{ status: 404, json: { error: { message: 'No endpoints found' } } }]);
  const r1 = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch: fail.fetch });
  assert.equal(r1.ok, false);
  assert.match(r1.error, /No endpoints found.*BYOK/);
  const limited = scriptedFetch([{ status: 429, json: { error: { message: 'slow down' } } }, { chunks: contentChunks(good()) }]);
  const r2 = await runAgent({ prompt: 'x', apiKey: 'k', model: MODEL, fetch: limited.fetch });
  assert.equal(r2.ok, true);
  assert.equal(limited.calls.length, 2);
});

test('agent: a missing key fails before any request', async () => {
  const { fetch, calls } = scriptedFetch([]);
  const run = await runAgent({ prompt: 'x', apiKey: '', model: MODEL, fetch });
  assert.match(run.error, /API key/);
  assert.equal(calls.length, 0);
});

test('partial answer preview while JSON is still streaming', () => {
  assert.equal(partialAnswer('{"answer": "The time is 9'), 'The time is 9');
  assert.equal(partialAnswer('{"answer": "a\\"b\\nc", "result"'), 'a"b\nc');
  assert.equal(partialAnswer('{"result": "x"'), null);
  assert.equal(partialAnswer('{"answer": "caf\\u00e9'), 'café');
});

test('cost estimate uses Vertex list prices', () => {
  assert.equal(estimateCost('google/gemini-3.1-flash-lite', 1_000_000, 1_000_000), 1.75);
  assert.equal(estimateCost('google/gemini-3.5-flash-lite', 1000, 100), 0.00055);
});

test('every tool has a valid definition', async () => {
  const names = new Set();
  for (const def of toolDefinitions()) {
    assert.match(def.function.name, /^[a-z0-9_]{1,64}$/);
    assert.ok(!names.has(def.function.name));
    names.add(def.function.name);
    assert.equal(def.function.parameters.type, 'object');
    for (const r of def.function.parameters.required) assert.ok(def.function.parameters.properties[r], `${def.function.name}.${r}`);
  }
  assert.ok(names.size >= 20);
});

test('mock stream helper splits bodies', async () => {
  const res = streamResponse('data: {"x":1}\n\n', { pieceSize: 3 });
  assert.equal(await res.text(), 'data: {"x":1}\n\n');
});
