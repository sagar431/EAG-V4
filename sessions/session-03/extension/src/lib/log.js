// Export a DevKit Agent run in the class (code5.py) format:
// Iteration N → LLM response → tool call → tool result → … → final answer.
// The run object never contains the API key or headers; exports only use whitelisted fields.

const pretty = (v) => {
  try { return JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() : x), 2) ?? 'null'; } catch { return String(v); }
};
const parseArgs = (a) => { if (typeof a !== 'string') return a ?? {}; try { return JSON.parse(a); } catch { return a; } };
const fence = (lang, text) => `\`\`\`${lang}\n${String(text).replace(/```/g, '`\u200b``')}\n\`\`\``;

/** Plain, key-free data for the JSON export. */
export function transcriptToJson(run) {
  return {
    format: 'devkit-agent-log/1',
    prompt: run.prompt ?? '',
    model: run.model,
    started_at: run.startedAt ?? null,
    providers: run.providers ?? [],
    vertex_route: run.routeOk ?? null,
    ok: !!run.ok,
    error: run.error ?? null,
    iterations: (run.transcript ?? []).map((t) => ({
      iteration: t.iteration,
      mode: t.mode,
      llm_response: t.llm ? { content: t.llm.content, tool_calls: t.llm.tool_calls.map((c) => ({ name: c.name, arguments: parseArgs(c.arguments) })) } : null,
      thought: t.thought || null,
      tool_results: (t.tools ?? []).map((x) => ({ name: x.name, args: x.args, ok: x.ok, repeated: !!x.repeated, output: x.output })),
      ...(t.note ? { note_to_model: t.note } : {}),
      ...(t.invalid ? { rejected_reply_errors: t.invalid } : {}),
      ...(t.final ? { final: t.final } : {}),
    })),
    final_answer: run.final ?? null,
    tools_used: [...new Set((run.toolCalls ?? []).filter((c) => c.ok).map((c) => c.name))],
    stats: {
      model_calls: run.requests ?? 0,
      latency_ms: run.latencyMs ?? null,
      tokens_in: run.usage?.prompt ?? 0,
      tokens_out: run.usage?.completion ?? 0,
      estimated_cost_usd: run.estimatedCost ?? null,
    },
  };
}

/** Markdown log that reads like the code5.py terminal output. */
export function transcriptToMarkdown(run, { title = 'DevKit Agent log' } = {}) {
  const j = transcriptToJson(run);
  const out = [`# ${title}`, ''];
  out.push(`- **Prompt:** ${j.prompt}`, `- **Model:** \`${j.model}\``, `- **Date:** ${j.started_at ?? '—'}`,
    `- **Provider route:** ${j.providers.join(', ') || 'not reported'}${j.vertex_route === true ? ' (Google Vertex ✓)' : j.vertex_route === false ? ' (⚠ not Vertex)' : ''}`, '');
  out.push(`**User:** ${j.prompt}`, '');
  for (const it of j.iterations) {
    out.push(`## Iteration ${it.iteration}${it.mode === 'answer' ? ' (final answer requested)' : ''}`, '');
    if (!it.llm_response) { out.push('_No response (the request failed)._', ''); continue; }
    const calls = it.llm_response.tool_calls;
    out.push('**LLM response:**', '');
    if (it.llm_response.content) out.push(it.thought ? `> ${it.llm_response.content.replace(/\n/g, '\n> ')}` : fence('json', it.llm_response.content), '');
    if (calls.length) out.push(fence('json', pretty(calls.map((c) => ({ tool_name: c.name, tool_arguments: c.arguments })))), '');
    if (!it.llm_response.content && !calls.length) out.push('_(empty)_', '');
    for (const r of it.tool_results) {
      out.push(`**Tool call:** \`${r.name}(${JSON.stringify(r.args ?? {})})\`${r.repeated ? ' _(repeated an earlier deterministic call with the same arguments)_' : ''}`, '');
      out.push(`**Tool result${r.ok ? '' : ' (error)'}:**`, '', fence('json', pretty(r.output)), '');
    }
    if (it.note_to_model) out.push(`**Note sent to the model:** ${it.note_to_model}`, '');
    if (it.rejected_reply_errors) out.push(`**Reply rejected by schema validation:** ${it.rejected_reply_errors.join('; ')} → retrying once with these errors.`, '');
  }
  out.push('## Final answer', '');
  if (j.final_answer) {
    out.push(`**Agent answer:** ${j.final_answer.answer}`, '', `- **Result:** \`${j.final_answer.result}\``, `- **Tools used:** ${j.tools_used.join(', ') || 'none'}`);
  } else {
    out.push(`_No valid answer: ${j.error ?? 'unknown error'}_`, `- **Tools used:** ${j.tools_used.join(', ') || 'none'}`);
  }
  out.push(`- **Model calls:** ${j.stats.model_calls} · **Latency:** ${j.stats.latency_ms ?? '—'} ms · **Tokens in/out:** ${j.stats.tokens_in}/${j.stats.tokens_out}${j.stats.estimated_cost_usd != null ? ` · **Est. cost:** $${j.stats.estimated_cost_usd.toFixed(6)}` : ''}`, '');
  return out.join('\n');
}

export function logFileName(run, ext) {
  const ts = (run.startedAt ?? new Date().toISOString()).replace(/[:.]/g, '-').replace(/Z$/, '');
  return `devkit-agent-${ts}.${ext}`;
}
