// Transcript and log export, plus the 3 demo scenarios end to end (all mocked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAgent } from '../extension/src/lib/agent.js';
import { transcriptToMarkdown, transcriptToJson, logFileName } from '../extension/src/lib/log.js';
import { checkWatch } from '../extension/src/lib/watch.js';
import { scriptedFetch, toolCallChunks, contentChunks } from './helpers/mock.mjs';
import { DEMOS, runDemo } from './helpers/demos.mjs';

const FAKE_KEY = 'sk-or-v1-FAKEKEY1234567890abcdefFAKEKEY';

test('demo 1 (GitHub stars): fetch_json → create_watch, then the alarm notifies at 10 stars', async () => {
  const { run, chrome, web } = await runDemo(DEMOS[0]);
  assert.equal(run.ok, true, run.error);
  assert.deepEqual(run.toolCalls.map((t) => [t.name, t.ok]), [['fetch_json', true], ['create_watch', true]]);
  const watch = chrome.store.watches[0];
  assert.equal(watch.status, 'active');
  assert.deepEqual(chrome.calls.alarmsCreated[0], { name: `watch:${watch.id}`, periodInMinutes: 10 });
  web.requests.length = 0;
  const env = { chrome: chrome.chrome, fetch: async () => new Response(JSON.stringify({ stargazers_count: 10 }), { headers: { 'content-type': 'application/json' } }) };
  assert.equal((await checkWatch(watch.id, env)).status, 'triggered');
  assert.equal(chrome.calls.notifications.length, 1);
  assert.equal(chrome.calls.notifications[0].title, 'DevKit: EAG-V4 reached 10 stars');
});

test('demo 2 (JWT on page): read_current_page → jwt_decode → timestamp_convert → date_difference', async () => {
  const { run } = await runDemo(DEMOS[1]);
  assert.equal(run.ok, true, run.error);
  assert.deepEqual(run.toolCalls.map((t) => t.name), DEMOS[1].tools);
  assert.ok(run.toolCalls.every((t) => t.ok));
  const it = run.transcript;
  assert.match(it[0].tools[0].output.text, /eyJhbGci/);
  assert.equal(it[1].tools[0].output.payload.sub, 'user_42');
  assert.equal(it[2].tools[0].output.iso8601_in_zone, '2100-01-01T05:30:00+05:30');
  assert.ok(it[3].tools[0].output.days > 26000);
  assert.equal(run.final.result, 'no');
});

test('demo 3 (Bitcoin): fetch_json → create_watch below ₹50 lakh', async () => {
  const { run, chrome } = await runDemo(DEMOS[2]);
  assert.equal(run.ok, true, run.error);
  assert.equal(run.transcript[0].tools[0].output.value, 7800000);
  assert.equal(chrome.store.watches[0].condition, 'below');
  assert.equal(chrome.calls.notifications.length, 0);
});

test('transcript structure: iteration → LLM response → tool call → tool result → final', async () => {
  const { run } = await runDemo(DEMOS[0]);
  assert.deepEqual(run.transcript.map((t) => [t.iteration, t.mode, t.llm.tool_calls.map((c) => c.name), t.tools.length, !!t.final]),
    [[1, 'tool', ['fetch_json'], 1, false], [2, 'tool', ['create_watch'], 1, false], [3, 'tool', [], 0, true]]);
  assert.ok(run.transcript.every((t, i, a) => i === 0 || t.sent_messages > a[i - 1].sent_messages), 'each query carries all past interaction');
});

test('Markdown log reads like code5.py output', async () => {
  const { run } = await runDemo(DEMOS[1]);
  const md = transcriptToMarkdown(run);
  for (const s of ['# DevKit Agent log', '**User:** Is there a JWT', '## Iteration 1', '**LLM response:**', '> Thought: I need to read the page text', '"tool_name": "read_current_page"',
    '**Tool call:** `read_current_page({"what":"text"})`', '**Tool result:**', '## Iteration 4', '`date_difference(', '## Final answer', '**Agent answer:** Yes, the page has a JWT',
    '- **Tools used:** read_current_page, jwt_decode, timestamp_convert, date_difference', 'Google Vertex ✓']) assert.ok(md.includes(s), `missing: ${s}`);
  assert.ok(md.indexOf('## Iteration 1') < md.indexOf('**Tool call:** `read_current_page') && md.indexOf('**Tool call:** `read_current_page') < md.indexOf('## Iteration 2'));
});

test('the API key never appears in the transcript, Markdown or JSON', async () => {
  const { run, model } = await runDemo(DEMOS[0], { apiKey: FAKE_KEY });
  assert.equal(model.calls[0].headers.Authorization, `Bearer ${FAKE_KEY}`, 'the key was really used');
  for (const out of [JSON.stringify(run), transcriptToMarkdown(run), JSON.stringify(transcriptToJson(run))]) {
    assert.equal(out.includes(FAKE_KEY), false);
    assert.equal(/Authorization|Bearer/i.test(out), false);
  }
});

test('an invalid-then-retried answer and an error run are logged', async () => {
  const { fetch } = scriptedFetch([{ chunks: contentChunks('The answer is 4') }, { chunks: contentChunks(JSON.stringify({ answer: '4', result: '4', tools_used: [] })) }]);
  const run = await runAgent({ prompt: '2+2', apiKey: 'k', model: 'google/gemini-3.1-flash-lite', fetch });
  const md = transcriptToMarkdown(run);
  assert.match(md, /Reply rejected by schema validation:.*retrying once/);
  assert.match(md, /## Iteration 2 \(final answer requested\)/);
  assert.match(md, /```json\nThe answer is 4\n```/);
  const failed = await runAgent({ prompt: 'x', apiKey: 'k', model: 'google/gemini-3.1-flash-lite', fetch: scriptedFetch([{ status: 404, json: { error: { message: 'No endpoints found' } } }]).fetch });
  const md2 = transcriptToMarkdown(failed);
  assert.match(md2, /_No response \(the request failed\)\._/);
  assert.match(md2, /_No valid answer: No endpoints found/);
});

test('no empty Thought line when the model writes no text with its tool call', async () => {
  const { fetch } = scriptedFetch([{ chunks: toolCallChunks('base64_encode', { text: 'hi' }, { id: 'a' }) }, { chunks: contentChunks(JSON.stringify({ answer: 'aGk=', result: 'aGk=', tools_used: ['base64_encode'] })) }]);
  const run = await runAgent({ prompt: 'x', apiKey: 'k', model: 'google/gemini-3.1-flash-lite', fetch });
  const md = transcriptToMarkdown(run);
  assert.doesNotMatch(md, /^> *$/m);
  assert.doesNotMatch(md, /Thought/);
  assert.equal(transcriptToJson(run).iterations[0].thought, null);
});

test('JSON export shape and file names', async () => {
  const { run } = await runDemo(DEMOS[2]);
  const j = transcriptToJson(run);
  assert.equal(j.format, 'devkit-agent-log/1');
  assert.deepEqual(j.tools_used, ['fetch_json', 'create_watch']);
  assert.deepEqual(j.iterations[0].llm_response.tool_calls[0].arguments.json_path, '$.bitcoin.inr');
  assert.match(logFileName({ startedAt: '2026-12-24T10:20:30.123Z' }, 'md'), /^devkit-agent-2026-12-24T10-20-30-123\.md$/);
});
