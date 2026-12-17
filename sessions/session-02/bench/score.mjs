// Scoring helpers for the baseline task set: result checks, tool-use checks and the summary table.

export function normalize(value, { ci = false, numeric = false } = {}) {
  let s = String(value ?? '').trim().replace(/^[`'"]+|[`'"]+$/g, '').replace(/\.$/, '').trim();
  if (numeric) s = s.replace(/[,\s_]/g, '');
  return ci ? s.toLowerCase() : s;
}

/** Does `result` pass the task check? */
export function passes(check, result) {
  switch (check.kind) {
    case 'equals': return normalize(result, check) === normalize(check.value, check);
    case 'contains': return normalize(result, check).includes(normalize(check.value, check));
    case 'not_contains': return !normalize(result, check).includes(normalize(check.value, check));
    case 'regex': return new RegExp(check.value, check.ci ? 'i' : '').test(normalize(result));
    case 'all': return check.checks.every((c) => passes(c, result));
    default: throw new Error(`Unknown check kind "${check.kind}"`);
  }
}

export const getField = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Score one agent run against its task. */
export function scoreRun(task, run) {
  const called = new Set(run.toolCalls.filter((c) => c.ok).map((c) => c.name));
  return {
    id: task.id,
    success: !!(run.ok && passes(task.check, run.final.result)),
    validFirst: run.firstValid === true,
    validFinal: run.ok,
    retried: run.retried,
    rightTools: task.expect_tools.every((t) => called.has(t)),
    toolCalls: run.toolCalls.map((c) => c.name),
    result: run.final?.result ?? null,
    latencyMs: run.latencyMs,
    ttftMs: run.ttftMs,
    promptTokens: run.usage.prompt,
    completionTokens: run.usage.completion,
    estimatedCost: run.estimatedCost,
    reportedCost: run.usage.reportedCost,
    upstreamCost: run.usage.upstreamCost,
    providers: run.providers,
    routeOk: run.routeOk,
    error: run.error,
  };
}

const pct = (n, d) => (d ? `${n}/${d} (${Math.round((100 * n) / d)}%)` : '—');
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function summarize(model, scores) {
  const n = scores.length;
  const lat = scores.map((s) => s.latencyMs);
  return {
    model,
    tasks: n,
    success: scores.filter((s) => s.success).length,
    validFirst: scores.filter((s) => s.validFirst).length,
    validFinal: scores.filter((s) => s.validFinal).length,
    retried: scores.filter((s) => s.retried).length,
    rightTools: scores.filter((s) => s.rightTools).length,
    avgLatencyMs: Math.round(avg(lat)),
    medianLatencyMs: Math.round(median(lat)),
    avgTtftMs: Math.round(avg(scores.map((s) => s.ttftMs).filter((x) => x !== null))),
    promptTokens: scores.reduce((a, s) => a + s.promptTokens, 0),
    completionTokens: scores.reduce((a, s) => a + s.completionTokens, 0),
    estimatedCost: scores.reduce((a, s) => a + (s.estimatedCost ?? 0), 0),
    reportedCost: scores.reduce((a, s) => a + s.reportedCost, 0),
    upstreamCost: scores.reduce((a, s) => a + s.upstreamCost, 0),
    vertexRoute: scores.filter((s) => s.routeOk === true).length,
    nonVertexRoute: scores.filter((s) => s.routeOk === false).length,
    errors: scores.filter((s) => s.error).length,
  };
}

const usd = (x) => (x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`);

export function markdownTable(summaries) {
  const rows = summaries.map((s) => `| \`${s.model}\` | ${pct(s.success, s.tasks)} | ${pct(s.validFirst, s.tasks)} | ${pct(s.validFinal, s.tasks)} | ${pct(s.rightTools, s.tasks)} | ${(s.avgLatencyMs / 1000).toFixed(2)} s / ${(s.medianLatencyMs / 1000).toFixed(2)} s | ${(s.avgTtftMs / 1000).toFixed(2)} s | ${s.promptTokens.toLocaleString('en-US')} / ${s.completionTokens.toLocaleString('en-US')} | ${usd(s.estimatedCost)} | ${s.vertexRoute}/${s.tasks}${s.nonVertexRoute ? ` ⚠ ${s.nonVertexRoute} non-Vertex` : ''} |`);
  return [
    '| Model | Success | Valid JSON (1st try) | Valid JSON (after 1 retry) | Correct tools | Latency avg / median | First token avg | Tokens in / out | Est. Vertex cost | Vertex route |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n');
}

export function taskTable(model, scores) {
  return [
    `| Task | Success | JSON 1st try | Retried | Tools called | Result | Latency |`,
    '|---|---|---|---|---|---|---|',
    ...scores.map((s) => `| ${s.id} | ${s.success ? '✅' : '❌'} | ${s.validFirst ? '✅' : '❌'} | ${s.retried ? 'yes' : ''} | ${s.toolCalls.join(', ') || '—'} | ${s.error ? `⚠ ${String(s.error).slice(0, 70).replace(/\|/g, '/')}` : `\`${String(s.result ?? '').slice(0, 50).replace(/\|/g, '/')}\``} | ${(s.latencyMs / 1000).toFixed(2)} s |`),
  ].join('\n');
}
