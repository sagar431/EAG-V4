#!/usr/bin/env node
// Run the baseline task set on Vertex Gemini models through OpenRouter and record the results.
//
//   node bench/run.mjs --mock                 Dry run with a fake model (no key, no network)
//   node bench/run.mjs                        Live run on both Vertex models (needs OPENROUTER_API_KEY)
//   node bench/run.mjs --models google/gemini-3.1-flash-lite --tasks t01,t05
//
// The API key is read from the environment or sessions/session-02/.env and is never printed or written.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAgent } from '../../session-01/src/lib/agent.js';
import { VERTEX_MODELS, VERTEX_ROUTING } from '../../session-01/src/lib/llm.js';
import { scoreRun, summarize, markdownTable, taskTable } from './score.mjs';
import { mockModelFor } from './mock.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

const mock = flag('mock');
const models = (opt('models') ?? VERTEX_MODELS.map((m) => m.id).join(',')).split(',').map((s) => s.trim()).filter(Boolean);
const unknown = models.filter((m) => !VERTEX_MODELS.some((v) => v.id === m));
if (unknown.length) { console.error(`Not an allowed Vertex model: ${unknown.join(', ')}`); process.exit(2); }

const { tasks: allTasks } = JSON.parse(readFileSync(join(root, 'tasks/baseline.json'), 'utf8'));
const only = opt('tasks')?.split(',');
const tasks = only ? allTasks.filter((t) => only.some((o) => t.id.startsWith(o))) : allTasks;

function readKey() {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY.trim();
  const envFile = join(root, '.env');
  if (!existsSync(envFile)) return null;
  const m = readFileSync(envFile, 'utf8').match(/^\s*OPENROUTER_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?/m);
  return m ? m[1].trim() : null;
}

const apiKey = mock ? 'mock-key' : readKey();
if (!apiKey) { console.error('OPENROUTER_API_KEY not found in the environment or sessions/session-02/.env'); process.exit(2); }

console.log(`${mock ? 'MOCK dry run' : 'Live run'} · ${tasks.length} tasks × ${models.length} models · routing ${JSON.stringify(VERTEX_ROUTING)}`);
const startedAt = new Date().toISOString();
const report = { startedAt, mock, routing: VERTEX_ROUTING, models: [] };

for (const model of models) {
  const scores = [];
  console.log(`\n▶ ${model}`);
  for (const task of tasks) {
    // In mock mode, two tasks deliberately send a bad first answer so the retry path is exercised.
    const fetchImpl = mock ? mockModelFor(task, { misbehave: (t) => ({ t03: 'fence', t09: 'missing' })[t.id.slice(0, 3)] ?? null }).fetch : undefined;
    const run = await runAgent({ prompt: task.prompt, apiKey, model, fetch: fetchImpl });
    const s = scoreRun(task, run);
    s.attempts = run.attempts.map((a) => ({ ok: a.ok, stage: a.stage, errors: a.errors }));
    scores.push(s);
    console.log(`  ${s.success ? '✅' : '❌'} ${task.id.padEnd(22)} json1:${s.validFirst ? 'ok' : 'no'}${s.retried ? ' retried' : ''} tools:[${s.toolCalls.join(',')}] ${(s.latencyMs / 1000).toFixed(2)}s${s.routeOk === false ? ' ⚠ NON-VERTEX' : ''}${s.error ? ` ⚠ ${s.error.slice(0, 90)}` : ''}`);
    if (!mock) await new Promise((r) => setTimeout(r, 400)); // be gentle with rate limits
  }
  const summary = summarize(model, scores);
  report.models.push({ summary, scores });
}

const outDir = join(root, 'results');
mkdirSync(outDir, { recursive: true });
const base = mock ? 'mock-results' : 'results';
writeFileSync(join(outDir, `${base}.json`), JSON.stringify(report, null, 2));
const table = markdownTable(report.models.map((m) => m.summary));
const md = [
  `# ${mock ? 'MOCK dry run (fake model, not real results)' : 'Baseline results'}`,
  '',
  `Run: ${startedAt} · ${tasks.length} tasks · OpenRouter → Google Vertex only (\`allow_fallbacks: false\`)`,
  '',
  table,
  '',
  ...report.models.flatMap((m) => [`## ${m.summary.model}`, '', taskTable(m.summary.model, m.scores), '']),
].join('\n');
writeFileSync(join(outDir, `${base}.md`), md);

// Put the real results table into the Session 02 README between markers.
if (!mock) {
  const readme = join(root, 'README.md');
  const text = readFileSync(readme, 'utf8');
  const block = `<!-- results:start -->\n_Run ${startedAt.slice(0, 16).replace('T', ' ')} UTC, ${tasks.length} tasks. Full per-task results: [results/results.md](results/results.md)._\n\n${table}\n<!-- results:end -->`;
  if (/<!-- results:start -->[\s\S]*<!-- results:end -->/.test(text)) writeFileSync(readme, text.replace(/<!-- results:start -->[\s\S]*<!-- results:end -->/, block));
}

console.log(`\n${table}\n\nSaved results/${base}.md and results/${base}.json${mock ? '' : ', and updated README.md'}.`);
