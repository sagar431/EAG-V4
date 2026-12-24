// DevKit Agent: ask in plain English; a Vertex Gemini model picks DevKit tools, DevKit computes,
// and the streamed final answer is schema-validated JSON (one retry on failure).
// Session 3: web tools (read the page, fetch live JSON, background watches), the reasoning chain and log export.
import { h, copyText, toast, download } from '../ui/dom.js';
import { button, select, input, notice, kvTable, output, field, textarea } from '../ui/components.js';
import { runAgent } from '../lib/agent.js';
import { AGENT_TOOLS } from '../lib/agent-tools.js';
import { VERTEX_MODELS, DEFAULT_MODEL, partialAnswer } from '../lib/llm.js';
import { transcriptToMarkdown, transcriptToJson, logFileName } from '../lib/log.js';
import { loadWatches, describeCondition, cancelWatchTool, showNotification, describeNotification, STORAGE_KEY as WATCHES_KEY } from '../lib/watch.js';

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
  ['⭐ GitHub stars watch', 'Check the GitHub repo sagar431/EAG-V4 and alert me when it reaches 10 stars.'],
  ['🔑 JWT on this page', 'Is there a JWT on this page? Does it expire before Friday in IST?'],
  ['₿ Bitcoin price alert', "Get Bitcoin's INR price from CoinGecko and notify me if it drops below ₹50,00,000."],
  ['JWT expiry in IST', `Decode this JWT, then tell me when it expires in Asia/Kolkata time: ${JWT}`],
  ['Subnet check', 'What are the broadcast address and the number of usable hosts for 192.168.10.77/26?'],
  ['Color + contrast', 'Convert #4f46e5 to HSL, then check its contrast ratio as text on white. Does it pass WCAG AA?'],
  ['Cron', 'Explain the cron expression "30 9 * * 1-5" and list its next 3 runs.'],
  ['Clean + decode', 'Remove the tracking parameters from https://shop.example.com/p?id=7&utm_source=mail&fbclid=abc and Base64-encode the clean URL.'],
];

const fmtMs = (ms) => (ms == null ? '—' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);
const usd = (x) => (x == null ? '—' : x < 0.01 ? `$${x.toFixed(6)}` : `$${x.toFixed(4)}`);
const pretty = (s) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return String(s ?? ''); } };

const hasPermissions = () => typeof chrome !== 'undefined' && !!chrome.permissions?.request;

/** "Allow <host>" button. chrome.permissions.request must run inside the click. */
function allowButton(origin, host, onGranted) {
  const b = button(`Allow ${host}`, async () => {
    if (!hasPermissions()) { toast('Site access can only be granted inside the extension', 'error'); return; }
    let ok = false;
    try { ok = await chrome.permissions.request({ origins: [origin] }); } catch (e) { toast(e.message, 'error'); return; }
    if (ok) { b.disabled = true; b.querySelector('span').textContent = `✓ ${host} allowed`; toast(`${host} allowed`, 'success'); onGranted?.(); } else toast('Permission was not granted', 'error');
  }, { kind: 'primary' });
  return b;
}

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
  const sitesList = h('div.agent-sites');
  const siteInput = input({ placeholder: 'api.github.com', label: 'Site to allow' });
  const watchesBox = h('div.agent-watches');
  const notifyStatus = h('span.hint');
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
    field('Allowed sites (for fetch_json, create_watch and reading pages)', h('div', sitesList, h('div.row', siteInput,
      button('Allow', async () => {
        const host = siteInput.value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) { toast('Enter a host such as api.github.com', 'error'); return; }
        if (!hasPermissions()) return;
        try { if (await chrome.permissions.request({ origins: [`https://${host}/*`] })) { siteInput.value = ''; toast(`${host} allowed`, 'success'); } } catch (e) { toast(e.message, 'error'); }
        refreshSites();
      }))), 'Chrome asks you to confirm each site. DevKit never sends cookies or credentials to these sites.'),
    field('Notifications', h('div.row', button('Send test notification', async () => {
      const r = await showNotification(`test:${Date.now()}`, 'DevKit Agent test', 'If you can see this, watch notifications will reach you.', { chrome: globalThis.chrome });
      notifyStatus.textContent = describeNotification(r);
      notifyStatus.className = `hint${r.status === 'sent' ? '' : ' bad'}`;
    }, { kind: 'ghost' }), notifyStatus), 'Watches alert you with a Chrome notification. Use this to check that your browser and operating system show them.'),
    notice('Requests go to OpenRouter with provider routing {"only": ["google-vertex"], "allow_fallbacks": false}, so they are served by your Google Vertex BYOK and never fall back to another provider. Tool calls run locally in DevKit.'),
  );
  modelSel.addEventListener('change', () => saveSetting({ [MODEL_KEY]: modelSel.value }));

  async function refreshSites() {
    if (!hasPermissions()) { sitesList.replaceChildren(h('span.hint', 'Available inside the extension.')); return; }
    const { origins = [] } = await chrome.permissions.getAll();
    const optional = origins.filter((o) => /^https?:\/\/[^*]/.test(o));
    sitesList.replaceChildren(...(optional.length ? optional.map((o) => h('span.chip', o.replace(/^https?:\/\//, '').replace(/\/\*$/, ''),
      h('button.plain', { type: 'button', title: `Remove ${o}`, 'aria-label': `Remove ${o}`, onclick: async () => { await chrome.permissions.remove({ origins: [o] }); refreshSites(); } }, ' ✕'))) : [h('span.hint', 'No sites allowed yet.')]));
  }

  async function refreshWatches() {
    if (!hasStorage()) { watchesBox.replaceChildren(h('span.hint', 'Watches work inside the extension.')); return; }
    const list = (await loadWatches(chrome)).slice().reverse();
    if (!list.length) { watchesBox.replaceChildren(h('span.hint', 'No watches yet. Ask the agent to "alert me when…".')); return; }
    watchesBox.replaceChildren(...list.map((w) => h(`div.agent-watch.${w.status}`,
      h('div.agent-watch-main', h('strong', w.label), h('span.badge', w.status),
        h('div.hint', `${w.json_path} ${describeCondition(w)} · every ${w.interval_minutes} min · last value ${JSON.stringify(w.last_value)}${w.last_checked ? ` at ${new Date(w.last_checked).toLocaleTimeString()}` : ''}`),
        w.last_error ? h('div.hint.bad', w.last_error) : null,
        w.notification ? h(`div.hint${w.notification.status === 'sent' ? '' : '.bad'}`, `🔔 ${describeNotification(w.notification)}`) : null),
      w.status === 'active' ? button('Cancel', async () => { await cancelWatchTool({ id: w.id }, { chrome }); }, { kind: 'ghost' }) : null)));
  }
  const onStorage = (changes, area) => {
    if (!root.isConnected) { chrome.storage.onChanged.removeListener(onStorage); chrome.permissions?.onAdded?.removeListener(refreshSites); chrome.permissions?.onRemoved?.removeListener(refreshSites); return; }
    if (area === 'local' && changes[WATCHES_KEY]) refreshWatches();
  };
  if (hasStorage()) {
    chrome.storage.onChanged.addListener(onStorage);
    chrome.permissions?.onAdded?.addListener(refreshSites);
    chrome.permissions?.onRemoved?.addListener(refreshSites);
  }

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
          current?.querySelector('.agent-step-title') && (current.querySelector('.agent-step-title').textContent = e.answerMode || /^\s*[{`]/.test(buffer) ? 'Model is writing the answer…' : 'Model is responding…');
        } else if (e.type === 'thought') {
          live.hidden = true;
          step('thought', `💭 ${e.text}`);
        } else if (e.type === 'tool_call') {
          current = step('tool', `🔧 ${e.name}`, h('pre.agent-args', pretty(e.args)));
        } else if (e.type === 'tool_result') {
          const out = e.output;
          current?.append(h(`details.agent-result${e.ok ? '' : '.bad'}`, { open: !e.ok }, h('summary', e.repeated ? 'DevKit result (repeated an earlier deterministic call with the same arguments)' : e.ok ? 'DevKit result' : `Tool error: ${out?.error ?? ''}`), h('pre', JSON.stringify(out, null, 2).slice(0, 3000))));
          if (!e.ok && out?.code === 'needs_permission' && out.origin) {
            current?.append(h('div.row.agent-allow', allowButton(out.origin, out.host ?? out.origin, () => { refreshSites(); toast('Allowed. Click "Run agent" again.', 'success'); }), h('span.hint', 'Then click "Run agent" again.')));
          }
        } else if (e.type === 'invalid') {
          step('invalid', `⚠ Reply ${e.attempt} failed schema validation. Retrying with the errors…`, h('ul', e.errors.map((x) => h('li', x))));
        } else if (e.type === 'final') {
          step('ok', '✓ Answer validated against the JSON schema');
        }
      },
    });
    runBtn.disabled = false; stopBtn.hidden = true; live.hidden = true;
    showResult(run);
    refreshWatches();
  }

  function showResult(run) {
    const badge = (cls, text) => h(`span.badge.${cls}`, text);
    const badges = h('div.chips',
      run.ok ? (run.firstValid ? badge('added', 'Valid JSON on first try') : badge('changed', 'Valid JSON after 1 retry')) : badge('removed', run.attempts.length ? 'Invalid JSON after retry' : 'Failed'),
      run.routeOk === true ? badge('added', `Vertex ✓ (${run.providers.join(', ')})`) : run.routeOk === false ? badge('removed', `⚠ Not Vertex: ${run.providers.join(', ')}`) : badge('', 'Provider not reported'),
      badge('', `${run.toolCalls.length} tool call${run.toolCalls.length === 1 ? '' : 's'}`),
    );
    const exports = h('div.row.agent-export',
      button('Export log (.md)', () => download(transcriptToMarkdown(run), logFileName(run, 'md'), 'text/markdown'), { iconName: 'download' }),
      button('Export JSON', () => download(JSON.stringify(transcriptToJson(run), null, 2), logFileName(run, 'json'), 'application/json'), { kind: 'ghost', iconName: 'download' }),
      h('span.hint', `${run.transcript.length} iteration${run.transcript.length === 1 ? '' : 's'} · conversation, tool calls and results`));
    const metrics = kvTable([
      ['Model', run.model], ['Latency', fmtMs(run.latencyMs)], ['First token', fmtMs(run.ttftMs)], ['Model calls', run.requests],
      ['Tokens in / out', `${run.usage.prompt} / ${run.usage.completion}`], ['Est. Vertex cost', usd(run.estimatedCost)],
      ['OpenRouter reported cost', usd(run.usage.reportedCost)],
    ], { copyable: false });
    if (!run.ok) {
      result.replaceChildren(...[badges, h('div.error', run.error), run.attempts.length ? h('details', h('summary', 'Rejected replies'), h('pre', run.attempts.map((a, i) => `#${i + 1}: ${a.raw}\n→ ${a.errors.join('; ')}`).join('\n\n'))) : null, exports, metrics].filter(Boolean));
      return;
    }
    const json = output({ rows: 6, label: 'Validated JSON', filename: 'agent-answer.json', mime: 'application/json' });
    json.set(JSON.stringify(run.final, null, 2));
    result.replaceChildren(...[
      badges,
      h('div.agent-answer', run.final.answer),
      run.final.result ? h('div.agent-result-row', h('span.hint', 'Result'), h('button.chip.mono', { type: 'button', title: 'Copy result', onclick: () => copyText(run.final.result) }, run.final.result)) : null,
      exports, json, metrics,
    ].filter(Boolean));
  }

  prompt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); start(); } });
  root.append(
    settings,
    field('What do you need?', prompt, '⌘/Ctrl + Enter to run.'),
    h('div.chips', EXAMPLES.map(([label, text]) => h('button.chip', { type: 'button', onclick: () => { prompt.value = text; prompt.focus(); } }, label))),
    h('div.row', runBtn, stopBtn),
    timeline, live, result,
    h('section.agent-watch-section', h('h3', 'Watches'), watchesBox),
    h('details', h('summary', `Tools the agent can use (${AGENT_TOOLS.length})`), h('ul.agent-tools', AGENT_TOOLS.map((t) => h('li', h('code', t.name), ' — ', t.description)))),
  );
  loadSettings().then((s) => { savedKey = s.key; modelSel.value = s.model; setKeyStatus(); });
  refreshSites();
  refreshWatches();
}

export default [{
  id: 'devkit-agent',
  name: 'DevKit Agent',
  category: 'AI',
  tags: ['text', 'json'],
  description: 'Ask in plain English; Gemini on Vertex reads pages, fetches live data, watches values and calls DevKit tools',
  keywords: 'ai agent llm gemini vertex openrouter chat assistant tools function calling streaming json schema watch alert monitor notification page api',
  render,
}];
