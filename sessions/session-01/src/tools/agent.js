// DevKit Agent: ask in plain English; a Vertex Gemini model picks DevKit tools, DevKit computes,
// and the streamed final answer is schema-validated JSON (one retry on failure).
import { h, copyText, toast } from '../ui/dom.js';
import { button, select, input, notice, kvTable, output, field, textarea } from '../ui/components.js';
import { runAgent } from '../lib/agent.js';
import { AGENT_TOOLS } from '../lib/agent-tools.js';
import { VERTEX_MODELS, DEFAULT_MODEL, partialAnswer } from '../lib/llm.js';

const KEY = 'openrouterKey';
const MODEL_KEY = 'agentModel';
let memoryKey = ''; // used only outside the extension (e.g. opening panel.html as a file)
const hasStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local;
async function loadSettings() {
  if (!hasStorage()) return { key: memoryKey, model: DEFAULT_MODEL };
  const s = await chrome.storage.local.get([KEY, MODEL_KEY]);
  return { key: s[KEY] ?? '', model: VERTEX_MODELS.some((m) => m.id === s[MODEL_KEY]) ? s[MODEL_KEY] : DEFAULT_MODEL };
}
async function saveSetting(obj) { if (hasStorage()) await chrome.storage.local.set(obj); else if (KEY in obj) memoryKey = obj[KEY]; }

const JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzQyIiwibmFtZSI6IkFuYSBTaWx2YSIsInJvbGVzIjpbImFkbWluIiwiYmlsbGluZyJdLCJpYXQiOjE3MzM4MTc2MDAsImV4cCI6NDEwMjQ0NDgwMH0.1deKtYPPISy4KaViXtUvADEeiXcYbb9NW7PBk8N1tnk';
const EXAMPLES = [
  ['JWT expiry in IST', `Decode this JWT, then tell me when it expires in Asia/Kolkata time: ${JWT}`],
  ['Subnet check', 'What are the broadcast address and the number of usable hosts for 192.168.10.77/26?'],
  ['Color + contrast', 'Convert #4f46e5 to HSL, then check its contrast ratio as text on white. Does it pass WCAG AA?'],
  ['Cron', 'Explain the cron expression "30 9 * * 1-5" and list its next 3 runs.'],
  ['Clean + decode', 'Remove the tracking parameters from https://shop.example.com/p?id=7&utm_source=mail&fbclid=abc and Base64-encode the clean URL.'],
];

const fmtMs = (ms) => (ms == null ? '—' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);
const usd = (x) => (x == null ? '—' : x < 0.01 ? `$${x.toFixed(6)}` : `$${x.toFixed(4)}`);
const pretty = (s) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return String(s ?? ''); } };

function render(root, ctx) {
  const settings = h('details.agent-settings');
  const keyInput = input({ type: 'password', placeholder: 'sk-or-v1-…', label: 'OpenRouter API key' });
  keyInput.autocomplete = 'off';
  const keyStatus = h('span.hint');
  const modelSel = select(VERTEX_MODELS.map((m) => [m.id, `${m.label} · $${m.price.input}/$${m.price.output} per 1M`]), { label: 'Model' });
  const prompt = textarea({ rows: 4, mono: false, value: ctx.input ?? '', placeholder: 'Ask in plain English, e.g. "Decode this JWT and tell me if it has expired"', label: 'Task' });
  const runBtn = button('Run agent', () => start(), { kind: 'primary', iconName: 'play' });
  const stopBtn = button('Stop', () => controller?.abort(), { kind: 'ghost' });
  stopBtn.hidden = true;
  const timeline = h('ol.agent-steps', { 'aria-live': 'polite' });
  const live = h('div.agent-live', { hidden: true }, h('div.agent-live-label', 'Streaming answer'), h('div.agent-live-text'));
  const result = h('div');
  let controller = null;
  let savedKey = '';

  const setKeyStatus = () => { keyStatus.textContent = savedKey ? `Key saved in this browser (…${savedKey.slice(-4)})` : 'No key saved'; settings.open = !savedKey; };

  settings.append(
    h('summary', 'Settings: OpenRouter key and Vertex model'),
    field('OpenRouter API key', h('div.row', keyInput,
      button('Save', async () => {
        const v = keyInput.value.trim();
        if (!/^sk-or-/.test(v)) { toast('That does not look like an OpenRouter key (sk-or-…)', 'error'); return; }
        await saveSetting({ [KEY]: v });
        savedKey = v; keyInput.value = ''; setKeyStatus(); toast('Key saved', 'success');
      }),
      button('Remove', async () => { await saveSetting({ [KEY]: '' }); savedKey = ''; setKeyStatus(); toast('Key removed'); }, { kind: 'ghost' })),
      'Stored only in this browser (chrome.storage.local), never synced or written to any file. Use a key with a spending limit.'),
    keyStatus,
    field('Model', modelSel),
    notice('Requests go to OpenRouter with provider routing {"only": ["google-vertex"], "allow_fallbacks": false}, so they are served by your Google Vertex BYOK and never fall back to another provider. Tool calls run locally in DevKit.'),
  );
  modelSel.addEventListener('change', () => saveSetting({ [MODEL_KEY]: modelSel.value }));

  function step(kind, title, detail) {
    const li = h(`li.agent-step.${kind}`, h('div.agent-step-title', title), detail ?? null);
    timeline.append(li);
    return li;
  }

  async function start() {
    const task = prompt.value.trim();
    if (!task) { prompt.focus(); return; }
    if (!savedKey) { settings.open = true; keyInput.focus(); toast('Add your OpenRouter key first', 'error'); return; }
    controller = new AbortController();
    runBtn.disabled = true; stopBtn.hidden = false;
    timeline.replaceChildren(); result.replaceChildren();
    const liveText = live.querySelector('.agent-live-text');
    let buffer = '';
    let current = null;
    const run = await runAgent({
      prompt: task, apiKey: savedKey, model: modelSel.value, signal: controller.signal,
      onEvent(e) {
        if (e.type === 'request') { buffer = ''; liveText.textContent = ''; live.hidden = true; current = step('model', e.answerMode ? 'Asking for the final answer (tools off, strict JSON schema)…' : e.step === 0 ? 'Asking the model…' : 'Model is reading the tool results…'); }
        else if (e.type === 'delta') {
          buffer += e.text;
          live.hidden = false;
          liveText.textContent = partialAnswer(buffer) ?? buffer; // show the answer text as it arrives
          current?.querySelector('.agent-step-title') && (current.querySelector('.agent-step-title').textContent = 'Model is writing the answer…');
        } else if (e.type === 'tool_call') {
          current = step('tool', `🔧 ${e.name}`, h('pre.agent-args', pretty(e.args)));
        } else if (e.type === 'tool_result') {
          current?.append(h(`details.agent-result${e.ok ? '' : '.bad'}`, h('summary', e.repeated ? 'DevKit result (repeated an earlier deterministic call with the same arguments)' : e.ok ? 'DevKit result' : 'Tool error'), h('pre', JSON.stringify(e.output, null, 2).slice(0, 3000))));
        } else if (e.type === 'invalid') {
          step('invalid', `⚠ Reply ${e.attempt} failed schema validation. Retrying with the errors…`, h('ul', e.errors.map((x) => h('li', x))));
        } else if (e.type === 'final') {
          step('ok', '✓ Answer validated against the JSON schema');
        }
      },
    });
    runBtn.disabled = false; stopBtn.hidden = true; live.hidden = true;
    showResult(run);
  }

  function showResult(run) {
    const badge = (cls, text) => h(`span.badge.${cls}`, text);
    const badges = h('div.chips',
      run.ok ? (run.firstValid ? badge('added', 'Valid JSON on first try') : badge('changed', 'Valid JSON after 1 retry')) : badge('removed', run.attempts.length ? 'Invalid JSON after retry' : 'Failed'),
      run.routeOk === true ? badge('added', `Vertex ✓ (${run.providers.join(', ')})`) : run.routeOk === false ? badge('removed', `⚠ Not Vertex: ${run.providers.join(', ')}`) : badge('', 'Provider not reported'),
      badge('', `${run.toolCalls.length} tool call${run.toolCalls.length === 1 ? '' : 's'}`),
    );
    const metrics = kvTable([
      ['Model', run.model], ['Latency', fmtMs(run.latencyMs)], ['First token', fmtMs(run.ttftMs)], ['Model calls', run.requests],
      ['Tokens in / out', `${run.usage.prompt} / ${run.usage.completion}`], ['Est. Vertex cost', usd(run.estimatedCost)],
      ['OpenRouter reported cost', usd(run.usage.reportedCost)],
    ], { copyable: false });
    if (!run.ok) {
      result.replaceChildren(badges, h('div.error', run.error), run.attempts.length ? h('details', h('summary', 'Rejected replies'), h('pre', run.attempts.map((a, i) => `#${i + 1}: ${a.raw}\n→ ${a.errors.join('; ')}`).join('\n\n'))) : null, metrics);
      return;
    }
    const json = output({ rows: 6, label: 'Validated JSON', filename: 'agent-answer.json', mime: 'application/json' });
    json.set(JSON.stringify(run.final, null, 2));
    result.replaceChildren(
      badges,
      h('div.agent-answer', run.final.answer),
      run.final.result ? h('div.agent-result-row', h('span.hint', 'Result'), h('button.chip.mono', { type: 'button', title: 'Copy result', onclick: () => copyText(run.final.result) }, run.final.result)) : null,
      json, metrics,
    );
  }

  prompt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); start(); } });
  root.append(
    settings,
    field('What do you need?', prompt, '⌘/Ctrl + Enter to run.'),
    h('div.chips', EXAMPLES.map(([label, text]) => h('button.chip', { type: 'button', onclick: () => { prompt.value = text; prompt.focus(); } }, label))),
    h('div.row', runBtn, stopBtn),
    timeline, live, result,
    h('details', h('summary', `Tools the agent can use (${AGENT_TOOLS.length})`), h('ul.agent-tools', AGENT_TOOLS.map((t) => h('li', h('code', t.name), ' — ', t.description)))),
  );
  loadSettings().then((s) => { savedKey = s.key; modelSel.value = s.model; setKeyStatus(); });
}

export default [{
  id: 'devkit-agent',
  name: 'DevKit Agent',
  category: 'AI',
  tags: ['text', 'json'],
  description: 'Ask in plain English; Gemini on Vertex calls DevKit tools and returns validated JSON',
  keywords: 'ai agent llm gemini vertex openrouter chat assistant tools function calling streaming json schema',
  render,
}];
