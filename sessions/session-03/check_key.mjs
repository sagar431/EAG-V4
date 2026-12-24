// Live check of your OpenRouter key and Vertex-only routing. You run this yourself: `node check_key.mjs`
// It reads OPENROUTER_API_KEY from the environment or ../session-02/.env and never prints the key.
// It makes one ~10-token request (a tiny fraction of a cent).
import { readFileSync, existsSync } from 'node:fs';

const envFile = new URL('../session-02/.env', import.meta.url);
const fromFile = existsSync(envFile) ? readFileSync(envFile, 'utf8').match(/^\s*OPENROUTER_API_KEY\s*=\s*["']?([^"'\r\n]+)/m)?.[1] : '';
const key = (process.env.OPENROUTER_API_KEY ?? fromFile ?? '').trim();
if (!key) { console.log('No OPENROUTER_API_KEY found'); process.exit(1); }
const auth = { Authorization: `Bearer ${key}` };

// 1. Is the key valid? Shows usage and limit only.
const info = await fetch('https://openrouter.ai/api/v1/key', { headers: auth });
const d = (await info.json().catch(() => ({}))).data ?? {};
console.log('Key valid:', info.ok, '| usage $', d.usage, '| limit', d.limit ?? 'none');

// 2. Does a Vertex-only request work? Prints the provider that served it.
const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    model: 'google/gemini-3.1-flash-lite',
    max_tokens: 10,
    messages: [{ role: 'user', content: 'Reply with OK' }],
    provider: { only: ['google-vertex'], allow_fallbacks: false },
  }),
});
const j = await res.json().catch(() => ({}));
console.log('Vertex call:', res.status, '| provider:', j.provider ?? j.error?.message, '| reply:', j.choices?.[0]?.message?.content);
