// DevKit Agent: the model chooses DevKit tools, DevKit computes the answers,
// and the final reply must be JSON that matches ANSWER_SCHEMA (validated, with one retry).
import { AGENT_TOOLS, toolDefinitions } from './agent-tools.js';
import { validate, checkJsonReply } from './schema.js';
import { chatStream, buildBody, estimateCost, DEFAULT_MODEL } from './llm.js';

export const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    answer: { type: 'string', minLength: 1, description: 'Short answer for the user, 1-3 sentences.' },
    result: { type: 'string', description: 'Only the key value that was asked for (an ISO date, a hash, a cron description, "yes"/"no"...). Empty string if there is none.' },
    tools_used: { type: 'array', items: { type: 'string' }, description: 'Names of the DevKit tools you called.' },
  },
  required: ['answer', 'result', 'tools_used'],
};

export const RESPONSE_FORMAT = { type: 'json_schema', json_schema: { name: 'devkit_answer', strict: true, schema: ANSWER_SCHEMA } };

export const SYSTEM_PROMPT = [
  'You are DevKit Agent, a developer assistant inside a Chrome extension.',
  'You have DevKit tools for encodings, hashes, dates, cron, JWTs, URLs, JSON, regex, networking, colors, semver, units and more.',
  'You can also act on the web: read_current_page reads the tab the user is looking at, fetch_json reads live data from a public JSON API,',
  'and create_watch keeps checking a JSON value in the background and sends a Chrome notification once when a condition is met (list_watches, cancel_watch manage them).',
  'Always use a tool for any conversion, calculation, decoding, hashing, validation or live data. Never compute or guess these yourself.',
  'You may call several tools in sequence, using one result as the next input.',
  'Each time you call tools, first write one short sentence that starts with "Thought:" explaining why.',
  'If a tool returns an error, read its "hint" and "example", fix the arguments and try again, or explain the problem in the final answer.',
  'When you have the answer, reply with ONLY a JSON object, no markdown fences and no other text, in exactly this shape:',
  '{"answer": "<1-3 sentences for the user>", "result": "<only the key value asked for>", "tools_used": ["<tool names>"]}',
].join('\n');

export function retryMessage(errors) {
  return `Your previous reply was rejected because it does not match the required JSON schema:\n${errors.map((e) => `- ${e}`).join('\n')}\nReply again with ONLY a JSON object of the form {"answer": string, "result": string, "tools_used": string[]}. No markdown fences, no extra text.`;
}

export const FINAL_NUDGE = 'You now have the tool results you need. Do not call any more tools. Reply with ONLY the final JSON object {"answer": string, "result": string, "tools_used": string[]}.';

export const REPEAT_REMINDER = 'Note: your last tool call(s) repeated earlier deterministic calls with the same tool and arguments. If you already have what you need, give the final JSON answer; otherwise call a different tool.';
export const STUCK_TURNS_LIMIT = 2;

/** JSON for a tool message, preserving the tool's own output shape (arrays, primitives, null, any "note" field). */
export function serializeToolOutput(value) {
  const json = JSON.stringify(value === undefined ? null : value, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
  return json === undefined ? 'null' : json; // e.g. a function or symbol result
}

/** Stable signature of a call: tool name + arguments with sorted keys. */
export function callSignature(name, args) {
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
  return `${name}:${JSON.stringify(canon(args ?? {}))}`;
}

/** Tools are non-deterministic unless they say otherwise (`deterministic: true` or a function of the args). */
export function isDeterministic(tool, args) {
  if (!tool) return false;
  return typeof tool.deterministic === 'function' ? !!tool.deterministic(args ?? {}) : tool.deterministic === true;
}

const clip = (s, n = 4000) => (s.length > n ? `${s.slice(0, n)}… (truncated ${s.length - n} chars)` : s);

/** Human-readable argument list from a JSON schema, e.g. "url: string (required), json_path?: string". */
export function describeArgs(schema = {}) {
  const props = schema.properties ?? {};
  const req = new Set(schema.required ?? []);
  const names = Object.keys(props);
  if (!names.length) return 'no arguments ({})';
  return names.map((n) => {
    const p = props[n];
    const type = p.enum ? p.enum.map((e) => JSON.stringify(e)).join(' | ') : [].concat(p.type ?? 'any').join(' | ');
    return `${n}${req.has(n) ? '' : '?'}: ${type}${req.has(n) ? ' (required)' : ''}`;
  }).join(', ');
}

export const defaultEnv = () => ({ fetch: globalThis.fetch?.bind(globalThis), chrome: globalThis.chrome, now: () => Date.now() });

/**
 * Run one tool call from the model. Bad arguments are reported back to the model instead of crashing.
 * Every error says what went wrong and how to fix it (expected arguments, an example, or a hint).
 */
export async function executeToolCall(call, toolMap, env = defaultEnv()) {
  const tool = toolMap.get(call.function.name);
  const help = (t) => ({ expected: describeArgs(t.parameters), ...(t.example ? { example: t.example } : {}) });
  if (!tool) return { ok: false, args: null, output: { error: `Unknown tool "${call.function.name}".`, hint: `Use one of: ${[...toolMap.keys()].join(', ')}.` } };
  let args;
  try {
    args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
  } catch {
    return { ok: false, args: call.function.arguments, output: { error: 'Tool arguments were not valid JSON.', hint: 'Send the arguments as one JSON object.', ...help(tool) } };
  }
  const errors = validate(tool.parameters, args);
  if (errors.length) return { ok: false, args, output: { error: `Invalid arguments for ${tool.name}`, details: errors, ...help(tool) } };
  try {
    return { ok: true, args, output: await tool.run(args, env) };
  } catch (e) {
    const output = { error: `${tool.name} failed: ${e.message}` };
    if (e.hint) output.hint = e.hint;
    if (e.code) output.code = e.code;
    if (e.data && typeof e.data === 'object') Object.assign(output, e.data);
    if (tool.example) output.example = tool.example;
    return { ok: false, args, output };
  }
}

export { toolError } from './web-tools.js';

/**
 * Run the agent on one prompt.
 * onEvent receives: {type:'request', step} {type:'delta', text} {type:'tool_call', name, args}
 *   {type:'tool_result', name, ok, output} {type:'invalid', attempt, errors} {type:'final', value}
 */
export async function runAgent({
  prompt, apiKey, model = DEFAULT_MODEL, tools = AGENT_TOOLS, fetch, signal, onEvent = () => {},
  maxSteps = 6, maxRetries = 1, useResponseFormat = true, env,
}) {
  const toolEnv = { ...defaultEnv(), ...(env ?? {}) };
  const toolMap = new Map(tools.map((t) => [t.name, t]));
  const defs = toolDefinitions(tools);
  const messages = [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: prompt }];
  const run = {
    ok: false, model, final: null, error: null, attempts: [], firstValid: null, retried: false,
    toolCalls: [], requests: 0, providers: [], routeOk: null, repeatedCalls: 0, forcedAnswer: false,
    usage: { prompt: 0, completion: 0, reportedCost: 0, upstreamCost: 0 }, latencyMs: 0, ttftMs: null,
    prompt, startedAt: new Date().toISOString(), transcript: [],
  };
  const started = Date.now();
  // Two phases. Gemini keeps calling tools when tools and a JSON response_format are sent together,
  // so the tool phase sends tools only, and the answer phase sends tool_choice "none" + the strict schema.
  let answerMode = false;
  const seen = new Set(); // signatures of deterministic calls made in earlier turns (no outputs are stored)
  let stuckTurns = 0; // consecutive tool turns that contained only repeats
  try {
    for (let step = 0; step < maxSteps; step++) {
      if (step === maxSteps - 1 && !answerMode) {
        answerMode = true;
        messages.push({ role: 'user', content: FINAL_NUDGE });
        run.lastStepNudge = true;
      }
      onEvent({ type: 'request', step, answerMode });
      const entry = { iteration: step + 1, mode: answerMode ? 'answer' : 'tool', sent_messages: messages.length, llm: null, thought: '', tools: [] };
      run.transcript.push(entry);
      const callStart = Date.now();
      const res = await chatStream({
        apiKey, fetch, signal,
        body: buildBody({
          model, messages, tools: defs,
          toolChoice: answerMode ? 'none' : 'auto',
          responseFormat: answerMode && useResponseFormat ? RESPONSE_FORMAT : undefined,
        }),
        onDelta: (text) => onEvent({ type: 'delta', text }),
      });
      run.requests++;
      entry.llm = { content: res.content || '', tool_calls: res.toolCalls.map((c) => ({ name: c.function.name, arguments: c.function.arguments })), provider: res.provider ?? null };
      if (run.ttftMs === null && res.ttftMs !== null) run.ttftMs = callStart - started + res.ttftMs;
      if (res.provider && !run.providers.includes(res.provider)) run.providers.push(res.provider);
      if (res.vertex === false) run.routeOk = false;
      else if (res.vertex === true && run.routeOk !== false) run.routeOk = true;
      if (res.usage) {
        run.usage.prompt += res.usage.prompt_tokens ?? 0;
        run.usage.completion += res.usage.completion_tokens ?? 0;
        run.usage.reportedCost += res.usage.cost ?? 0;
        run.usage.upstreamCost += res.usage.cost_details?.upstream_inference_cost ?? 0;
      }

      if (res.toolCalls.length && !answerMode) {
        const assistant = { role: 'assistant', content: res.content || '', tool_calls: res.toolCalls };
        if (res.reasoningDetails.length) assistant.reasoning_details = res.reasoningDetails;
        messages.push(assistant);
        const thought = (res.content || '').trim();
        if (thought) {
          entry.thought = thought;
          onEvent({ type: 'thought', text: thought });
        }
        // A turn makes progress if at least one call is new, non-deterministic, or failed.
        // Only a turn made entirely of repeats of earlier deterministic calls is "stuck".
        let progress = false;
        const thisTurn = new Set();
        for (const call of res.toolCalls) {
          onEvent({ type: 'tool_call', name: call.function.name, args: call.function.arguments });
          // Every call is executed for real; results are never served from a cache.
          const r = await executeToolCall(call, toolMap, toolEnv);
          run.toolCalls.push({ name: call.function.name, args: r.args, ok: r.ok });
          const sig = r.ok && isDeterministic(toolMap.get(call.function.name), r.args) ? callSignature(call.function.name, r.args) : null;
          const repeat = !!sig && seen.has(sig);
          if (repeat) run.repeatedCalls++; else progress = true;
          if (sig) thisTurn.add(sig);
          // The tool output is sent exactly as returned; notes about repeats go in a separate message.
          onEvent({ type: 'tool_result', name: call.function.name, ok: r.ok, output: r.output, repeated: repeat });
          entry.tools.push({ name: call.function.name, args: r.args, ok: r.ok, output: r.output, repeated: repeat });
          messages.push({ role: 'tool', tool_call_id: call.id, content: clip(serializeToolOutput(r.output)) });
        }
        for (const sig of thisTurn) seen.add(sig);
        stuckTurns = progress ? 0 : stuckTurns + 1;
        if (stuckTurns >= STUCK_TURNS_LIMIT) {
          // Two turns in a row with nothing new (A-A-A, A-B-A-B...): stop calling tools and answer.
          answerMode = true;
          run.forcedAnswer = true;
          messages.push({ role: 'user', content: FINAL_NUDGE });
          entry.note = FINAL_NUDGE;
        } else if (stuckTurns > 0) {
          messages.push({ role: 'user', content: REPEAT_REMINDER });
          entry.note = REPEAT_REMINDER;
        }
        continue;
      }

      // A final reply: it must be JSON that matches the schema. A tool call in answer mode counts as invalid.
      const check = res.toolCalls.length
        ? { ok: false, stage: 'tool_call', errors: ['You called a tool instead of giving the final answer. All needed tool results are above.'] }
        : checkJsonReply(res.content, ANSWER_SCHEMA);
      run.attempts.push({ ok: check.ok, stage: check.stage ?? null, errors: check.errors, raw: clip(res.content, 2000) });
      if (run.firstValid === null) run.firstValid = check.ok;
      if (check.ok) {
        run.ok = true;
        run.final = check.value;
        entry.final = check.value;
        onEvent({ type: 'final', value: check.value });
        break;
      }
      onEvent({ type: 'invalid', attempt: run.attempts.length, errors: check.errors });
      entry.invalid = check.errors;
      if (run.attempts.length > maxRetries) { run.error = `The reply was still invalid after ${maxRetries} retry: ${check.errors.join('; ')}`; break; }
      run.retried = true;
      answerMode = true; // the retry is enforced with tool_choice "none" and the strict schema
      if (res.content) messages.push({ role: 'assistant', content: res.content });
      messages.push({ role: 'user', content: retryMessage(check.errors) });
    }
    if (!run.ok && !run.error) run.error = `Stopped after ${maxSteps} model calls without a final answer.`;
  } catch (e) {
    run.error = e.message;
    run.errorStatus = e.status;
  }
  run.latencyMs = Date.now() - started;
  run.estimatedCost = estimateCost(model, run.usage.prompt, run.usage.completion);
  return run;
}
