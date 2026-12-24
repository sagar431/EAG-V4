// The 3 README demo examples, scripted with a fake model and fake web/chrome. Used for tests and MOCK logs only.
import { runAgent } from '../../extension/src/lib/agent.js';
import { scriptedFetch, toolCallChunks, contentChunks } from './mock.mjs';
import { mockChrome, routeFetch } from './chrome.mjs';

export const DEMO_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzQyIiwibmFtZSI6IkFuYSBTaWx2YSIsInJvbGVzIjpbImFkbWluIiwiYmlsbGluZyJdLCJpYXQiOjE3MzM4MTc2MDAsImV4cCI6NDEwMjQ0NDgwMH0.1deKtYPPISy4KaViXtUvADEeiXcYbb9NW7PBk8N1tnk';
const GH = 'https://api.github.com/repos/sagar431/EAG-V4';
const BTC = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=inr';

const step = (thought, name, args, id) => ({ chunks: [{ provider: 'Google', choices: [{ index: 0, delta: { content: thought } }] }, ...toolCallChunks(name, args, { id })] });
const final = (answer, result, tools) => ({ chunks: contentChunks(JSON.stringify({ answer, result, tools_used: tools })) });

export const DEMOS = [
  {
    id: 'github-stars-watch',
    prompt: 'Check the GitHub repo sagar431/EAG-V4 and alert me when it reaches 10 stars.',
    tools: ['fetch_json', 'create_watch'],
    script: [
      step('Thought: I need the current star count from the GitHub API.', 'fetch_json', { url: GH, json_path: '$.stargazers_count' }, 'c1'),
      step('Thought: It has 7 stars, so I will watch for more than 9.', 'create_watch', { url: GH, json_path: '$.stargazers_count', condition: 'above', threshold: 9, interval_minutes: 10, label: 'EAG-V4 reached 10 stars' }, 'c2'),
      final('The repo has 7 stars now. I will check every 10 minutes and notify you once it reaches 10.', '7', ['fetch_json', 'create_watch']),
    ],
    web: { [GH]: { full_name: 'sagar431/EAG-V4', stargazers_count: 7 } },
  },
  {
    id: 'jwt-on-page-expiry',
    prompt: 'Is there a JWT on this page? Does it expire before Friday in IST?',
    tools: ['read_current_page', 'jwt_decode', 'timestamp_convert', 'date_difference'],
    page: { text: `API docs\nExample token: ${DEMO_JWT}\nUse it in the Authorization header.` },
    script: [
      step('Thought: I need to read the page text to find a JWT.', 'read_current_page', { what: 'text' }, 'c1'),
      step('Thought: There is a token starting with eyJ; I will decode it.', 'jwt_decode', { token: DEMO_JWT }, 'c2'),
      step('Thought: exp is 4102444800; convert it to IST.', 'timestamp_convert', { value: '4102444800', time_zone: 'Asia/Kolkata' }, 'c3'),
      step('Thought: Compare Friday end of day with the expiry.', 'date_difference', { from: '2026-12-25T23:59:59+05:30', to: '2100-01-01T05:30:00+05:30' }, 'c4'),
      final('Yes, the page has a JWT for user_42. It expires on 1 Jan 2100, 05:30 IST, so it does not expire before Friday.', 'no', ['read_current_page', 'jwt_decode', 'timestamp_convert', 'date_difference']),
    ],
  },
  {
    id: 'bitcoin-inr-watch',
    prompt: "Get Bitcoin's INR price from CoinGecko and notify me if it drops below ₹50,00,000.",
    tools: ['fetch_json', 'create_watch'],
    script: [
      step('Thought: Get the live BTC price in INR from CoinGecko.', 'fetch_json', { url: BTC, json_path: '$.bitcoin.inr' }, 'c1'),
      step('Thought: The price is above ₹50 lakh, so create a "below" watch.', 'create_watch', { url: BTC, json_path: '$.bitcoin.inr', condition: 'below', threshold: 5000000, interval_minutes: 5, label: 'Bitcoin below ₹50 lakh' }, 'c2'),
      final('Bitcoin is ₹78,00,000 now. I will check every 5 minutes and notify you once it drops below ₹50,00,000.', '7800000', ['fetch_json', 'create_watch']),
    ],
    web: { [BTC]: { bitcoin: { inr: 7800000 } } },
  },
];

export async function runDemo(demo, { apiKey = 'sk-or-v1-mock-0000000000000000000000' } = {}) {
  const c = mockChrome({ granted: ['https://api.github.com/*', 'https://api.coingecko.com/*'], tab: { id: 7, url: 'https://docs.example.com/auth' }, page: demo.page ?? {} });
  const web = routeFetch(demo.web ?? {});
  const model = scriptedFetch(demo.script);
  const events = [];
  const run = await runAgent({ prompt: demo.prompt, apiKey, model: 'google/gemini-3.1-flash-lite', fetch: model.fetch, env: { fetch: web.fetch, chrome: c.chrome, now: Date.now }, onEvent: (e) => events.push(e) });
  return { run, events, chrome: c, web, model };
}
