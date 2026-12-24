# Session 03 — DevKit Agent: an Agentic AI Chrome Plugin

**Phase:** Part I — Agentic AI Engineering
**Status:** Built and tested with mocks · demo video published · 4 live-run logs added

| | |
|---|---|
| **YouTube demo** | https://www.youtube.com/watch?v=HxqV6UHJC9w |
| **Code** | [`extension/`](extension/) (load `extension/src` in Chrome) |
| **LLM logs** | [`logs/`](logs/): 4 live-run exports (see [Demo examples](#demo-examples)) |

![DevKit Agent workflow: (1) the user asks in plain English in the side panel; (2) the Gemini agent plans and picks a tool; (3) the extension runs Read Current Page, Fetch Public JSON or Create Background Watch and returns the result, repeating in a loop; (4) the final answer appears in the side panel, or a watch sends a browser notification.](docs/devkit-agent-workflow.png)

*How DevKit Agent works.* A few labels in the diagram are simplified:
- **"Verified answer":** the final reply is checked against a JSON schema (`answer`, `result`, `tools_used`), with one retry if it doesn't match. This checks the reply's format, not whether the answer is correct.
- **"HTTP endpoints":** `fetch_json` only makes GET requests to `https://` URLs. Plain `http://` is allowed only for `localhost`, `127.0.0.1` and `[::1]`, and only on sites you've allowed.
- **"Notification on update":** a watch notifies **once**, when its condition is met (`above`, `below`, `equals`, or `changes` compared with the previous check), and then stops. It doesn't notify on every update.

The model is Gemini on Google Vertex, called through OpenRouter's tool-calling API.

## The assignment

Assignment 1 was a Chrome plugin and Assignment 2 added an LLM to it. Assignment 3 makes it an **agentic** plugin that handles something an LLM can't do alone. It must:

- call the LLM in a loop, with every query carrying all past interaction (query, LLM response, tool call, tool result, …);
- show the agent's reasoning chain: each tool call and its result, not only the final answer;
- use at least 3 custom tools, each with a clear name, a described schema and a helpful error message;
- come with a YouTube demo, the code, the LLM logs and a README listing which tools each example used.

## What I built

**DevKit Agent** runs in Chrome's side panel. You ask in plain English. A Gemini model on Google Vertex (through OpenRouter) chooses a tool, DevKit runs it, and the result goes back to the model. The loop repeats until the model gives a final answer, which is checked against a JSON schema.

Three new tools let the agent do what a model can't:

| Tool | What it does | Why the LLM can't do it alone |
|---|---|---|
| `read_current_page` | Reads the tab you're looking at: a summary, the selected text, the visible text or the links | The model can't see your browser |
| `fetch_json` | GETs live data from a public JSON API (GitHub, CoinGecko…) and can pick one value with JSONPath | The model's knowledge is out of date, so it would guess numbers |
| `create_watch` | Checks a value in the background and sends a Chrome notification once when it goes above or below a threshold, equals it, or changes | The model only runs when you ask, so it can't keep watching |

Two helper tools manage watches: `list_watches` and `cancel_watch`. The agent also keeps the **27 local DevKit tools** from Session 2 (JWT, timestamps, dates, hashes, Base64, JSONPath, subnets, colors, semver, units and more). That makes **32 tools**, so it can combine live web data with exact calculations.

### How each requirement is met

| Requirement | How |
|---|---|
| LLM called in a loop with all past interaction | `runAgent` in [`agent.js`](extension/src/lib/agent.js) keeps one `messages` list and sends all of it on every call. A test checks that each request carries more history than the one before. |
| Reasoning chain visible | The side panel shows 💭 **Thought** lines (the model is asked to begin each tool turn with `Thought:`), then 🔧 each tool call with its arguments, the tool result, and the validated answer. |
| 3+ custom tools | `read_current_page`, `fetch_json` and `create_watch` (plus `list_watches`, `cancel_watch`) in [`web-tools.js`](extension/src/lib/web-tools.js) and [`watch.js`](extension/src/lib/watch.js), registered in [`agent-tools.js`](extension/src/lib/agent-tools.js) |
| Clear name and described schema | Each tool has a `verb_noun` name, a description, a JSON Schema with typed, described, required and optional arguments, and an `example` of valid arguments |
| Helpful error messages | Each error says what went wrong and how to fix it, with the expected arguments and an example. See below. |
| LLM logs | **Export log (.md)** and **Export JSON** save a run as *Iteration N → LLM response → Tool call → Tool result → … → Final answer*, the same shape as the class [`code5.py`](class-code/code5.py) output |

### Helpful error messages

The model reads these errors and fixes its next call. Examples from the tests:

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

Other cases with their own messages:
- invalid URLs, or plain `http://` (allowed only for localhost);
- HTTP 401, 403, 404, 429 and 5xx responses, with a snippet of the response body;
- non-JSON responses, timeouts (10 s) and responses over 300 KB;
- pages that can't be read (`chrome://` pages, the Chrome Web Store) and missing selected text;
- a missing threshold, an unknown watch id, and unknown tools (the error lists the available ones).

## Demo examples

These logs are unedited **Export log (.md)** files from live runs on 24 Dec 2026. Each run used `google/gemini-3.1-flash-lite`, served by Google Vertex through OpenRouter.

| # | Prompt (as run) | Tools the agent used | Model calls | Log |
|---|---|---|---|---|
| 1 | *Check the GitHub repo sagar431/EAG-V4 and alert me when it reaches 10 stars.* | `fetch_json` → `create_watch` | 3 | [1-github-stars-watch.md](logs/1-github-stars-watch.md) |
| 2 | *Decode this public example JWT and tell me when it expires in IST and whether that is before Friday, December 25, 2026 in IST: …* | `jwt_decode` → `timestamp_convert` | 3 | [2-public-jwt-expiry-ist.md](logs/2-public-jwt-expiry-ist.md) |
| 3 | *Explain the cron expression 0 9 * * 1-5, and convert 2026-12-25T03:30:00Z to Asia/Kolkata.* | `cron_explain` + `timestamp_convert` (both in one turn) | 2 | [3-cron-and-timezone.md](logs/3-cron-and-timezone.md) |
| 4 | *List the existing demo watches and summarize their status.* | `list_watches` | 2 | [4-list-watches-status.md](logs/4-list-watches-status.md) |

**What each run shows:**
1. **Live data plus monitoring.** `fetch_json` read the repo's live star count (0 at the time). The model then called `create_watch` with `above 9`, which matches "reaches 10" for a whole-number count. At export time the watch was `active`, checking every 5 minutes. It was cancelled after the log was captured, so it isn't left running; log 4 shows it as `cancelled`.
2. **Multi-step chaining.** The model passed the `exp` claim from `jwt_decode` into `timestamp_convert`, which gave 2024-02-19 20:35:23 IST, so the token expired long before 25 Dec 2026. The token is a public, already-expired example from [GeeksforGeeks](https://www.geeksforgeeks.org/web-tech/json-web-token-jwt/), not a real credential.
3. **Two tools in one turn.** The model called both tools in a single turn, then answered from both results.
4. **Reading watch state.** `list_watches` returned the 4 watches stored in the browser at 08:11 UTC, with none active. The model summarized them correctly as 1 triggered and 3 cancelled:
   - **Todo 42 ID Watch** (`jsonplaceholder`, `$.id above 0`): cancelled.
   - **Bitcoin INR demo** (CoinGecko, `$.bitcoin.inr above 0`): triggered at value 4,435,654, with notification status `sent`.
   - **BTC INR 5M demo** (CoinGecko, `above 5000000`): cancelled at value 4,435,654.
   - **EAG-V4 stars** (from log 1): cancelled.

   `sent` means Chrome accepted the notification; it doesn't prove that macOS displayed it. The earlier watches came from test runs before these logs, which weren't exported.

Every log follows the loop the assignment asks for: *LLM response → tool call → tool result → next LLM response, … → final answer*. The full history is sent on every call, so later calls show more input tokens.

**Not covered by these logs:**
- **`read_current_page`:** the live page-reading attempt failed and wasn't exported, so it isn't verified live. It is tested only with mocks, and run 2 passes the JWT in the prompt instead.
- **The CoinGecko demo prompt:** there's no exported log for it. Log 4 only shows that two earlier CoinGecko watches existed, one triggered and one cancelled. It doesn't show the prompt or tool calls that created them.
- **Thought lines:** the model didn't write a `Thought:` sentence in any of these runs. The side panel shows each tool call and result, but no 💭 line appears for them.
- **Notifications:** no condition was met during runs 1–3. Log 4 records `sent` only for the earlier Bitcoin watch, and that is Chrome's acceptance, not on-screen proof.

`npm run logs:mock` writes **MOCK** example logs to `logs/mock/` to preview the format. They come from a fake model, are git-ignored, and aren't submission logs.

## Install and run

1. In `chrome://extensions`, remove the Session 1 DevKit if it's installed, so you don't have two copies.
2. Turn on **Developer mode**, click **Load unpacked** and choose `sessions/session-03/extension/src`. This copy has a green-and-teal sparkle icon, so it's easy to tell apart from the purple DevKit icon.
3. Open DevKit (toolbar icon, or ⌘/Ctrl + Shift + Y) → **DevKit Agent**.
4. In **Settings**, paste your OpenRouter key. It's stored only in this browser (`chrome.storage.local`) and is never exported.
5. Under **Allowed sites**, add `api.github.com` and `api.coingecko.com`, or click **Allow \<site\>** when the agent asks.
6. Click **Send test notification** to check that Chrome and macOS show notifications.
7. Run a demo, then use **Export log (.md)**.

Model access is the same as Session 2: Gemini served only by Google Vertex (`provider: { only: ["google-vertex"], allow_fallbacks: false }`). The default model is `google/gemini-3.1-flash-lite`; `google/gemini-3.5-flash-lite` can also be selected. To check your key and the Vertex route, run `node sessions/session-03/check_key.mjs`. It prints only whether the key is valid, its usage and the provider, never the key.

## Permissions

| Permission | Why |
|---|---|
| `scripting` + `activeTab` | `read_current_page` reads the tab you opened DevKit on |
| `alarms` | Runs watch checks in the background |
| `notifications` | Tells you when a watch's condition is met |
| `storage`, `sidePanel`, `contextMenus` | Settings, the key and watches; the side panel; right-click actions |
| Optional `https://*/*` | Requested **one site at a time** through Chrome's prompt when you click Allow. Nothing is granted up front |

`fetch_json` only makes GET requests over https, sends no cookies or credentials, and stops after 10 s or 300 KB.

## Tests

All tests use mocks, with no API key and no network.

```bash
cd sessions/session-03
npm test                     # 51 tests: tools, errors, watches and notifications, loop, transcript, logs, the 3 demos
cd extension
npm install && npm test      # 41 DevKit library tests
npm run test:e2e             # real Chrome with mocked OpenRouter and GitHub (takes several minutes)
```

The end-to-end test runs the agent in Chrome with a mocked model. It checks:
- the Thought line and the **Allow** button;
- that no request is made before a site is allowed;
- both exports, and that the key is not in them;
- cancelling a watch;
- a background alarm check.

Clicking **Allow** can't be tested automatically, because Chrome's permission prompt needs a real person.

## Files

```text
extension/src/lib/web-tools.js   fetch_json and read_current_page (URL rules, permissions, errors)
extension/src/lib/watch.js       watches, conditions, background checks, notification status
extension/src/lib/agent-tools.js 32 agent tools with schemas and examples
extension/src/lib/agent.js       agent loop, tool environment, error messages, Thought events, transcript
extension/src/lib/log.js         Markdown/JSON log export in the code5.py format
extension/src/tools/agent.js     side-panel UI: reasoning chain, Allow buttons, sites, watches, export
extension/src/background.js      alarms → watch checks → notifications
tests/                           mock-only tests and the 3 demo scenarios
logs/                            exported live-run logs (unedited)
check_key.mjs                    live key and Vertex route check (you run it)
class-code/                      code1.py … code5.py, class examples (not part of the submission)
```

`extension/` is a separate copy of DevKit made for this assignment, so the Session 1 and Session 2 submissions stay unchanged.

## Limitations

- Site access can only be granted by a click (a Chrome rule). The first run on a new site stops with an **Allow** button; click it, then run again.
- A watch notifies **once**, then stops. Checks run at most once a minute and only while Chrome is running.
- Chrome can confirm only that it accepted a notification. Whether it appears is up to the operating system: check macOS **System Settings → Notifications → Google Chrome** and Focus mode.
- **Thought** lines depend on the model, which doesn't always write one.
- There's no Telegram or email option, because that would mean storing a bot token or mail password in the extension.
- `read_current_page` can't read Chrome's own pages, the Web Store or the PDF viewer.

## Navigation

[← Session 02](../session-02/) · [Course home](../../README.md) · [Session 04 →](../session-04/)
