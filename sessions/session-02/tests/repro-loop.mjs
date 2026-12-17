// Reproduction of the live bug with a mock Gemini: when response_format is sent together with tools
// (and tool_choice is not "none"), the model keeps calling the tool instead of answering.
import { runAgent } from '../../session-01/src/lib/agent.js';
import { scriptedFetch, toolCallChunks, contentChunks } from '../bench/mock.mjs';

const answer = JSON.stringify({ answer: 'It is 2023-11-14T22:13:20Z.', result: '2023-11-14T22:13:20Z', tools_used: ['timestamp_convert'] });
export const forcedToolGemini = () => scriptedFetch((i, body) => {
  const hasResult = body.messages.some((m) => m.role === 'tool');
  if (body.tool_choice === 'none') return { chunks: contentChunks(answer) };
  if (body.response_format || !hasResult) return { chunks: toolCallChunks('timestamp_convert', { value: '1700000000', time_zone: 'UTC' }, { id: `call_${i}` }) };
  return { chunks: contentChunks(answer) };
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const { fetch, calls } = forcedToolGemini();
  const run = await runAgent({ prompt: 'Convert Unix timestamp 1700000000 to UTC ISO 8601', apiKey: 'k', model: 'google/gemini-3.1-flash-lite', fetch });
  console.log({ ok: run.ok, calls: calls.length, toolCalls: run.toolCalls.map((t) => t.name), error: run.error });
}
