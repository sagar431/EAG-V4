// A fake OpenRouter endpoint for tests and dry runs. No network and no API key needed.
// It streams Server-Sent Events in small pieces, so the real SSE parser is exercised.
import { AGENT_TOOL_MAP } from '../../extension/src/lib/agent-tools.js';
const getField = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

// Strings are raw SSE lines (e.g. ": OPENROUTER PROCESSING" keep-alive comments); objects become data events.
export const sse = (chunks) => `${chunks.map((c) => (typeof c === 'string' ? `${c}\n\n` : `data: ${JSON.stringify(c)}\n\n`)).join('')}data: [DONE]\n\n`;

export const contentChunks = (text, { provider = 'Google', pieces = 4 } = {}) => {
  const size = Math.max(1, Math.ceil(text.length / pieces));
  const parts = text.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? [''];
  return [
    ': OPENROUTER PROCESSING',
    ...parts.map((p) => ({ provider, model: 'mock', choices: [{ index: 0, delta: { content: p } }] })),
    { provider, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 120, completion_tokens: 30, cost: 0 } },
  ];
};

export const toolCallChunks = (name, args, { id = `call_${name}`, provider = 'Google', reasoning = true } = {}) => {
  const json = JSON.stringify(args);
  const half = Math.ceil(json.length / 2);
  return [
    { provider, choices: [{ index: 0, delta: { ...(reasoning ? { reasoning_details: [{ type: 'reasoning.encrypted', index: 0, data: 'sig-abc', format: 'google-gemini-v1' }] } : {}), tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '' } }] } }] },
    { provider, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: json.slice(0, half) } }] } }] },
    { provider, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: json.slice(half) } }] } }] },
    { provider, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 400, completion_tokens: 20, cost: 0 } },
  ];
};

/** Turn an SSE string into a fetch Response whose body arrives in `pieceSize`-byte pieces. */
export function streamResponse(body, { status = 200, pieceSize = 17, headers = {} } = {}) {
  const bytes = new TextEncoder().encode(body);
  let offset = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) { controller.close(); return; }
      controller.enqueue(bytes.slice(offset, offset + pieceSize));
      offset += pieceSize;
    },
  });
  return new Response(stream, { status, headers: { 'content-type': status === 200 ? 'text/event-stream' : 'application/json', ...headers } });
}

/**
 * A fetch() replacement that answers each call with the next scripted reply.
 * Each reply is { chunks } for a stream, or { status, json } for an HTTP error.
 * `calls` records every request body for assertions.
 */
export function scriptedFetch(replies) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const reply = typeof replies === 'function' ? replies(calls.length - 1, calls.at(-1).body) : replies[calls.length - 1];
    if (!reply) throw new Error(`Unexpected extra request #${calls.length}`);
    if (reply.status && reply.status !== 200) return new Response(JSON.stringify(reply.json ?? { error: { message: 'mock error' } }), { status: reply.status });
    return streamResponse(sse(reply.chunks));
  };
  return { fetch: fetchImpl, calls };
}

/**
 * A scripted "model" for dry runs of the benchmark: call the task's truth tool, then answer.
 * `misbehave(task)` can return 'fence' (markdown-wrapped JSON) or 'missing' (no result field)
 * on the first answer, to exercise validation and the single retry.
 */
export function mockModelFor(task, { misbehave = () => null, provider = 'Google' } = {}) {
  let toolOutput;
  return scriptedFetch((i, body) => {
    const last = body.messages.at(-1);
    if (i === 0) return { chunks: toolCallChunks(task.truth.tool, task.truth.args, { provider }) };
    if (last.role === 'tool') toolOutput = JSON.parse(last.content);
    const value = getField(toolOutput, task.truth.field);
    const result = typeof value === 'boolean' ? (task.check.value ?? String(value)) : Array.isArray(value) ? value.join(', ') : String(value);
    const answer = { answer: `DevKit computed: ${result}`, result, tools_used: [task.truth.tool] };
    const mode = last.role === 'tool' ? misbehave(task) : null;
    if (mode === 'fence') return { chunks: contentChunks('```json\n' + JSON.stringify(answer) + '\n```', { provider }) };
    if (mode === 'missing') return { chunks: contentChunks(JSON.stringify({ answer: answer.answer, tools_used: answer.tools_used }), { provider }) };
    return { chunks: contentChunks(JSON.stringify(answer), { provider }) };
  });
}

export { AGENT_TOOL_MAP };
