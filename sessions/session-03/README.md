# Session 03 — DevKit Agent: an Agentic AI Chrome Plugin

**Phase:** Part I — Agentic AI Engineering
**Status:** Built and mock-tested · live demo runs and video pending

**YouTube demo:** _Add the link after recording._
**Code:** [`extension/`](extension/) (load `extension/src` in Chrome)

## The assignment

Turn the Session 1 Chrome plugin with its Session 2 LLM into an **agentic** plugin that does something an LLM cannot do alone: call the LLM in a loop with the full history every time, show the reasoning chain and every tool call and result, and use at least 3 custom tools with a clear name, a described schema and helpful error messages.

## What I built

**DevKit Agent** runs in Chrome's side panel. You ask in plain English. The model (Gemini on Google Vertex, through OpenRouter) decides which tool to call, DevKit runs it, the result goes back to the model, and the loop repeats until the model gives a final answer.

Three new tools let the agent do what a model can't:

| Tool | What it does | Why the LLM can't do it alone |
|---|---|---|
| `read_current_page` | Reads the tab you are looking at: a summary, the selected text, the visible text, or the links | The model can't see your browser |
| `fetch_json` | GETs live data from a public JSON API (GitHub, CoinGecko…) and can pick one value with JSONPath | The model's knowledge is old; it would guess numbers |
| `create_watch` | Keeps checking a value in the background and sends a Chrome notification once when it goes above/below a threshold, equals it, or changes | The model only runs when you ask; it can't keep watching |

Helpers `list_watches` and `cancel_watch` manage watches. The agent also keeps the **27 local DevKit tools** from Session 2 (JWT, timestamps, dates, hashes, Base64, JSONPath, subnets, colors, semver, units…), so it can chain web data with exact calculations: **32 tools in total**.

### How the requirements are met

| Requirement | Where |
|---|---|
| LLM called in a loop; each query carries **all** past interaction (query, LLM response, tool call, tool result, …) | `runAgent` in [`extension/src/lib/agent.js`](extension/src/lib/agent.js): one `messages` array, sent in full on every call. A test checks that each request carries more history than the one before. |
| Show the reasoning chain, each tool call and result | The side panel shows 💭 *Thought* lines (the model is asked to start each tool turn with `Thought:`), then 🔧 each tool call with its arguments, then the DevKit result, then the validated answer. |
| At least 3 custom tools | `read_current_page`, `fetch_json`, `create_watch` (+ `list_watches`, `cancel_watch`) in [`web-tools.js`](extension/src/lib/web-tools.js) and [`watch.js`](extension/src/lib/watch.js), registered in [`agent-tools.js`](extension/src/lib/agent-tools.js) |
| Clear name and described schema | Every tool has a `verb_noun` name, a description and a JSON Schema with described, typed, required/optional arguments, plus an `example` of valid arguments |
| Helpful error messages | Every error says what went wrong, how to fix it (`hint`), what is expected and an example (see below) |
| LLM logs in the repository | **Export log (.md)** and **Export JSON** buttons save each run as *Iteration N → LLM response → Tool call → Tool result → … → Final answer*, the same shape as the class [`code5.py`](class-code/code5.py) output. Saved in [`logs/`](logs/) |

### Helpful error messages

The model reads these and fixes its next call. Examples from the tests:

```json
{ "error": "Invalid arguments for create_watch",
  "details": ["$.condition: must be one of \"above\", \"below\", \"equals\", \"changes\""],
  "expected": "url: string (required), json_path: string (required), condition: \"above\" | \"below\" | \"equals\" | \"changes\" (required), threshold?: number, interval_minutes?: integer, label: string (required)",
  "example": { "url": "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=inr", "json_path": "$.bitcoin.inr", "condition": "below", "threshold": 5000000, "interval_minutes": 5, "label": "Bitcoin below ₹50 lakh" } }
```

```json
{ "error": "fetch_json failed: json_path \"$.stars\" matched nothing in the response.",
  "hint": "Top-level keys are: stargazers_count, forks. Pick one, e.g. \"$.stargazers_count\"." }
```

```json
{ "error": "fetch_json failed: DevKit does not have permission to read api.github.com yet.",
  "code": "needs_permission", "origin": "https://api.github.com/*",
  "hint": "Ask the user to click \"Allow api.github.com\" under this tool result (or add it in Settings → Allowed sites), then run the request again." }
```

Other cases covered: invalid or plain-http URLs, HTTP 401/403/404/429/5xx with a body snippet, non-JSON responses, timeouts (10 s), bodies over 300 KB, restricted pages (`chrome://`, the Web Store), no selected text, missing thresholds, unknown watch ids, and unknown tools (the error lists the available ones).

## Demo examples

Logs are exported from the extension after each live run.

| # | Prompt | Tools the agent used | Log |
|---|---|---|---|
| 1 | *Check the GitHub repo sagar431/EAG-V4 and alert me when it reaches 10 stars.* | `fetch_json` → `create_watch` | _logs/1-github-stars-watch.md (add after the live run)_ |
| 2 | *Is there a JWT on this page? Does it expire before Friday in IST?* | `read_current_page` → `jwt_decode` → `timestamp_convert` → `date_difference` | _logs/2-jwt-on-page.md (add after the live run)_ |
| 3 | *Get Bitcoin's INR price from CoinGecko and notify me if it drops below ₹50,00,000.* | `fetch_json` → `create_watch` | _logs/3-bitcoin-watch.md (add after the live run)_ |

The model chooses its own tools, so a live run may use a slightly different sequence. Update the "Tools the agent used" column from each exported log. For demo 2, open a page that shows a JWT first (for example, paste one into a GitHub gist or a docs page).

`npm run logs:mock` writes **MOCK** versions of these 3 logs to `logs/mock/` (git-ignored) to preview the format. They come from a fake model and are not submission logs.

## Install and run

1. In `chrome://extensions`, **remove** the Session 1 DevKit if it is installed, so you don't have two copies.
2. Turn on **Developer mode**, click **Load unpacked**, choose `sessions/session-03/extension/src`.
3. Open DevKit (toolbar icon or ⌘/Ctrl + Shift + Y) → **DevKit Agent**.
4. **Settings:** paste your OpenRouter key again (this copy has a new extension ID, so it has its own storage). The key stays in `chrome.storage.local` and is never exported.
5. **Allowed sites:** add `api.github.com` and `api.coingecko.com`, or click **Allow <site>** when the agent asks.
6. Run a demo, then click **Export log (.md)** and save it into `sessions/session-03/logs/`.

Model access is the same as Session 2: Gemini models served only by Google Vertex (`provider: { only: ["google-vertex"], allow_fallbacks: false }`). Default model `google/gemini-3.1-flash-lite`; `google/gemini-3.5-flash-lite` can be selected. To check your key and the Vertex route yourself: `node sessions/session-03/check_key.mjs` (prints only validity, usage and the provider, never the key).

## Permissions

| Permission | Why |
|---|---|
| `scripting` + `activeTab` | `read_current_page` reads the tab you opened DevKit on |
| `alarms` | Runs watch checks in the background on a schedule |
| `notifications` | Tells you when a watch's condition is met |
| `storage`, `sidePanel`, `contextMenus` | Same as before: settings, key, watches; the side panel; right-click actions |
| Optional `https://*/*` | Asked **per site** with Chrome's prompt when you click Allow. Nothing is granted up front |

`fetch_json` only does GET requests over https (http only for localhost), sends no cookies or credentials, and stops after 10 s or 300 KB.

## Tests

All tests use mocks: no API key and no network.

```bash
cd sessions/session-03
npm test                     # 47 tests: tools, errors, watches, loop, transcript, logs, the 3 demos
cd extension
npm install && npm test      # 41 DevKit library tests
npm run test:e2e             # real Chrome with mocked OpenRouter and GitHub (several minutes)
```

The end-to-end test runs the agent in Chrome with a mocked model and checks the Thought line, the Allow button, that no request is made before permission, both exports (and that the key is not in them), cancelling a watch, and a background alarm run.

## Files

```text
extension/src/lib/web-tools.js   fetch_json and read_current_page (URL rules, permissions, errors)
extension/src/lib/watch.js       create/list/cancel watches, conditions, background checks, notifications
extension/src/lib/agent-tools.js 32 agent tools with schemas and examples
extension/src/lib/agent.js       agent loop, tool env, error messages, Thought events, transcript
extension/src/lib/log.js         Markdown/JSON log export in the code5.py format
extension/src/tools/agent.js     side-panel UI: reasoning chain, Allow buttons, sites, watches, export
extension/src/background.js      alarms → watch checks → notifications
tests/                           mock-only tests and the 3 demo scenarios
check_key.mjs                    live key and Vertex route check (you run it)
class-code/                      code1.py … code5.py, class examples from the session (not part of the submission)
```

`extension/` is a copy of DevKit made for this assignment, so the Session 1 and 2 submissions stay unchanged.

## Limitations

- Site access can only be granted by a click (a Chrome rule). The first run on a new site stops with an **Allow** button; click it and run again.
- A watch notifies **once**, then stops. Checks run at most once a minute (Chrome alarms) and only while Chrome is running.
- *Thought* lines depend on the model; it doesn't always write one.
- No Telegram or email: that would mean storing a bot token or mail password in the extension. Chrome notifications show the same idea without a secret.
- `read_current_page` can't read Chrome's own pages, the Web Store or the PDF viewer.

## Navigation

[← Session 02](../session-02/) · [Course home](../../README.md) · [Session 04 →](../session-04/)
