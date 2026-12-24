// OpenRouter chat client restricted to Google Vertex, with streaming (SSE) parsing.
// `fetch` is injectable so streaming and validation can be tested with mocks and no API key.

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/** Gemini models served through OpenRouter's Google Vertex provider. Prices: USD per 1M tokens, Vertex standard tier. */
export const VERTEX_MODELS = [
  { id: 'google/gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite · Vertex', price: { input: 0.25, output: 1.5 } },
  { id: 'google/gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite · Vertex', price: { input: 0.3, output: 2.5 } },
];
export const DEFAULT_MODEL = VERTEX_MODELS[0].id;

/** Only Google Vertex may serve the request. No fallback to Google AI Studio or any other provider. */
export const VERTEX_ROUTING = Object.freeze({ only: ['google-vertex'], allow_fallbacks: false, require_parameters: true });

export class LLMError extends Error {
  constructor(message, { status, code, retryable = false } = {}) {
    super(message);
    this.name = 'LLMError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function buildBody({ model, messages, tools, toolChoice, responseFormat, temperature = 0, maxTokens = 1200 }) {
  if (!VERTEX_MODELS.some((m) => m.id === model)) throw new LLMError(`"${model}" is not an allowed Vertex Gemini model.`);
  const body = { model, messages, stream: true, temperature, max_tokens: maxTokens, provider: { ...VERTEX_ROUTING, only: [...VERTEX_ROUTING.only] }, usage: { include: true } };
  if (tools?.length) {
    body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;
  }
  if (responseFormat) body.response_format = responseFormat;
  return body;
}

/** Incremental Server-Sent Events parser. Feed text chunks; get parsed JSON events back. */
export class SSEParser {
  constructor() { this.buffer = ''; this.done = false; }
  push(text) {
    this.buffer += text;
    const events = [];
    let nl;
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, nl).replace(/\r$/, '');
      this.buffer = this.buffer.slice(nl + 1);
      if (!line || line.startsWith(':')) continue; // blank separator or keep-alive comment
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') { this.done = true; continue; }
      try { events.push(JSON.parse(data)); } catch { throw new LLMError('The stream contained malformed JSON.'); }
    }
    return events;
  }
}

/** Merge one streamed chunk into the accumulated response. */
export function applyChunk(acc, chunk) {
  if (chunk.error) throw new LLMError(chunk.error.message || 'The provider returned an error.', { code: chunk.error.code, retryable: [429, 502, 503].includes(Number(chunk.error.code)) });
  if (chunk.provider) acc.provider = chunk.provider;
  if (chunk.model) acc.model = chunk.model;
  if (chunk.usage) acc.usage = chunk.usage;
  const choice = chunk.choices?.[0];
  if (!choice) return '';
  if (choice.finish_reason) acc.finishReason = choice.finish_reason;
  const delta = choice.delta ?? {};
  for (const tc of delta.tool_calls ?? []) {
    const i = tc.index ?? acc.toolCalls.length;
    const slot = (acc.toolCalls[i] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
    if (tc.id) slot.id = tc.id;
    if (tc.function?.name) slot.function.name += tc.function.name;
    if (tc.function?.arguments) slot.function.arguments += tc.function.arguments;
  }
  // Gemini 3 needs its reasoning details (thought signatures) sent back with tool-call turns.
  for (const rd of delta.reasoning_details ?? []) {
    const same = rd.index !== undefined && acc.reasoningDetails.find((x) => x.index === rd.index && x.type === rd.type);
    if (!same) { acc.reasoningDetails.push({ ...rd }); continue; }
    for (const f of ['text', 'summary']) if (typeof rd[f] === 'string') same[f] = (same[f] ?? '') + rd[f];
    for (const f of ['data', 'signature', 'id', 'format']) if (rd[f] !== undefined) same[f] = rd[f];
  }
  const text = typeof delta.content === 'string' ? delta.content : '';
  acc.content += text;
  return text;
}

/** True for OpenRouter's Vertex provider name; false for AI Studio or anything else; null if unknown. */
export function isVertexProvider(name) {
  if (!name) return null;
  if (/ai\s*studio/i.test(name)) return false;
  return /vertex/i.test(name) || /^google$/i.test(name.trim());
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new LLMError('Cancelled.', { code: 'aborted' })); }, { once: true });
});

async function errorFrom(res) {
  let message = `HTTP ${res.status}`;
  try {
    const j = JSON.parse(await res.text());
    message = j.error?.message ?? message;
    const raw = j.error?.metadata?.raw;
    if (raw) message += ` (${String(raw).slice(0, 200)})`;
  } catch { /* keep HTTP status */ }
  const hints = { 401: ' Check your OpenRouter API key.', 402: ' Your OpenRouter account needs credits, or BYOK billing failed.', 404: ' No Vertex endpoint is available for this request. Check the BYOK setup and model.' };
  return new LLMError(message + (hints[res.status] ?? ''), { status: res.status, retryable: [408, 429, 500, 502, 503, 504].includes(res.status) });
}

/**
 * Send one streamed chat request. Calls onDelta(text) for each content piece.
 * Retries rate limits and server errors (before any data arrives) up to `retries` times.
 */
export async function chatStream({ apiKey, body, fetch: fetchImpl = globalThis.fetch, signal, onDelta = () => {}, retries = 2, title = 'DevKit Agent' }) {
  if (!apiKey) throw new LLMError('Add your OpenRouter API key first.');
  for (let attempt = 0; ; attempt++) {
    const t0 = Date.now();
    let res;
    try {
      res = await fetchImpl(OPENROUTER_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'X-Title': title },
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      if (signal?.aborted) throw new LLMError('Cancelled.', { code: 'aborted' });
      throw new LLMError(`Could not reach OpenRouter: ${e.message}`, { retryable: false });
    }
    if (!res.ok) {
      const err = await errorFrom(res);
      if (err.retryable && attempt < retries) { await sleep(1500 * 2 ** attempt, signal); continue; }
      throw err;
    }
    const acc = { content: '', toolCalls: [], reasoningDetails: [], usage: null, provider: null, model: null, finishReason: null, ttftMs: null, ms: 0 };
    const parser = new SSEParser();
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const chunk of parser.push(decoder.decode(value, { stream: true }))) {
          const text = applyChunk(acc, chunk);
          if ((text || chunk.choices?.[0]?.delta?.tool_calls) && acc.ttftMs === null) acc.ttftMs = Date.now() - t0;
          if (text) onDelta(text);
        }
      }
      for (const chunk of parser.push(decoder.decode() + '\n')) { const text = applyChunk(acc, chunk); if (text) onDelta(text); }
    } catch (e) {
      if (signal?.aborted) throw new LLMError('Cancelled.', { code: 'aborted' });
      throw e instanceof LLMError ? e : new LLMError(`The stream broke: ${e.message}`);
    }
    acc.toolCalls = acc.toolCalls.filter(Boolean);
    acc.ms = Date.now() - t0;
    acc.vertex = isVertexProvider(acc.provider);
    return acc;
  }
}

/** Estimated Vertex list-price cost in USD from token counts. */
export function estimateCost(modelId, promptTokens = 0, completionTokens = 0) {
  const m = VERTEX_MODELS.find((x) => x.id === modelId);
  if (!m) return null;
  return (promptTokens * m.price.input + completionTokens * m.price.output) / 1e6;
}

/** Read the "answer" string out of partially streamed JSON, for a live preview. */
export function partialAnswer(text, field = 'answer') {
  const m = new RegExp(`"${field}"\\s*:\\s*"`).exec(text);
  if (!m) return null;
  let out = '';
  for (let i = m.index + m[0].length; i < text.length; i++) {
    const c = text[i];
    if (c === '"') return out;
    if (c !== '\\') { out += c; continue; }
    const n = text[i + 1];
    if (n === undefined) return out;
    if (n === 'u') {
      const hex = text.slice(i + 2, i + 6);
      if (hex.length < 4) return out;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
    } else { out += { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }[n] ?? n; i++; }
  }
  return out;
}
