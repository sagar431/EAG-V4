# Session 02 — DevKit Agent: Vertex Gemini, Streaming and Schema-Validated JSON

**Phase:** Part I — Agentic AI Engineering
**Status:** Built and mock-tested · live benchmark pending

**YouTube demo:** _Add the link after recording._

## The assignment

1. Open the Session 1 Chrome extension → **DevKit**.
2. Connect it to Gemini Flash → **Gemini Flash-Lite on Google Vertex, through OpenRouter (BYOK)**.
3. Add streaming → the answer appears while it arrives.
4. Make the model return JSON that follows a schema, validate every reply, and retry once with the error message.
5. Run the baseline task set on two models and record success, valid-JSON rate, latency and cost.
6. Show it in a short video and put the results table in this repository.

## What I built

**DevKit Agent** is a new tool in the DevKit side panel. You type a request in plain English, for example *"Decode this JWT and tell me when it expires in IST"*. Then:

1. The model chooses from **27 DevKit tools** (JWT, timestamps, Base64, hashes, cron, subnets, colors, semver, JSONPath, units and more).
2. DevKit runs each tool **locally** and sends the result back. The model never calculates anything itself, so the values come from tested code.
3. The model streams its final reply, and the answer text appears as it arrives.
4. The reply must be JSON that matches this schema:

```json
{ "answer": "1-3 sentences for the user", "result": "only the key value asked for", "tools_used": ["tool names"] }
```

5. DevKit validates every reply **strictly**: markdown fences, extra text, missing fields and wrong types all fail. On a failure it sends **one** retry that lists the exact errors. If the retry also fails, it reports the failure.

The same agent code (`session-01/src/lib/agent.js`) runs in the extension and in the benchmark, so the benchmark measures the code that ships.

## Models and routing

Only Gemini models served by **Google Vertex** are used. Every request sends:

```json
"provider": { "only": ["google-vertex"], "allow_fallbacks": false, "require_parameters": true }
```

so OpenRouter can't fall back to Google AI Studio or another provider. `require_parameters` makes OpenRouter pick only endpoints that support tools and JSON-schema output. Any other model ID is rejected before a request is sent.

| Model | Vertex list price (per 1M tokens, in / out) | Role |
|---|---|---|
| `google/gemini-3.1-flash-lite` | $0.25 / $1.50 | Default, cheapest Flash-class model on Vertex |
| `google/gemini-3.5-flash-lite` | $0.30 / $2.50 | Second model for comparison |

Prices come from OpenRouter's public endpoint list (Vertex standard tier) and are used to estimate cost. With BYOK, Google bills the inference to your Vertex account, so OpenRouter's own reported cost may be $0.

## Results

<!-- results:start -->
_Not run yet. Run `npm run bench` (see below) to fill in this table._
<!-- results:end -->

**Columns:**
- **Success:** the final JSON was valid and its `result` passed the task's automatic check.
- **Valid JSON (1st try):** the first final reply matched the schema without a retry.
- **Valid JSON (after 1 retry):** valid in the end, including retried answers.
- **Correct tools:** the agent successfully called every tool the task needs.
- **Latency:** the whole task including tool calls. **First token:** time to the first streamed token.
- **Est. Vertex cost:** tokens × Vertex list price.
- **Vertex route:** tasks where OpenRouter reported the Vertex provider.

## Baseline task set

[`tasks/baseline.json`](tasks/baseline.json) has 20 tasks, including 2 that need two tools in sequence (JWT → expiry time, URL → Base64 decode). Each task has:
- an **automatic check** on the `result` field (exact, contains, regex or a combination),
- the **tools it should use**,
- a **truth** call. `tests/tasks.test.mjs` runs DevKit's own tool to prove each expected answer, so none are typed in by hand.

## Run it

```bash
cd sessions/session-02
npm test              # 42 mock tests: SSE streaming, schema validation, retry, routing, ground truth. No key, no network.
npm run bench:mock    # full benchmark dry run with a fake model → results/mock-results.md (not real results)
```

**Live benchmark** (uses your key from `.env` as `OPENROUTER_API_KEY`; the key is never printed or saved):

```bash
node bench/run.mjs --models google/gemini-3.1-flash-lite --tasks t01   # 1-task smoke test first
npm run bench                                                          # 20 tasks × 2 models
```

This writes `results/results.md` and `results/results.json` and replaces the table above. A full run is about 40 tasks × 2–3 model calls, which costs well under one US cent at list price.

**In the extension:** reload DevKit in `chrome://extensions`, open **DevKit Agent**, paste your OpenRouter key under **Settings**, and pick a model. The key is stored only in `chrome.storage.local`.

## Files

```text
session-01/src/lib/llm.js          OpenRouter client: Vertex-only routing, SSE stream parser, route check, cost
session-01/src/lib/schema.js       JSON Schema validator + strict JSON reply check
session-01/src/lib/agent-tools.js  27 DevKit functions exposed as tools
session-01/src/lib/agent.js        Agent loop: tool calls → validated JSON answer → one retry
session-01/src/tools/agent.js      DevKit Agent side-panel UI
session-02/tasks/baseline.json     20 tasks with checks and ground truth
session-02/bench/run.mjs           Benchmark runner (live or --mock)
session-02/bench/score.mjs         Scoring and tables
session-02/bench/mock.mjs          Fake OpenRouter that streams SSE in small pieces
session-02/tests/                  Mock tests
```

## Verification

- [x] **Streaming:** the SSE parser handles split lines, keep-alive comments and `[DONE]`. Content arrives in pieces and streamed tool-call arguments are joined (mock tests). The live answer preview works in the extension (end-to-end test with a mocked OpenRouter).
- [x] **Schema validation:** valid replies pass. Fences, prose, missing fields, wrong types and extra fields are rejected with precise messages.
- [x] **Retry once:** the retry includes the errors; a second failure stops without a third call.
- [x] **Routing:** every request is `stream: true` and Vertex-only, unknown models are refused, and an AI Studio provider is flagged.
- [x] **Key safety:** the key goes only in the `Authorization` header, never in a request body, a log or a file.
- [x] **Tool errors:** bad arguments, unknown tools and tool exceptions go back to the model instead of crashing.
- [x] **Ground truth:** all 20 expected answers are confirmed by DevKit's own tools.
- [ ] **Live run on both models:** pending.
- [ ] **Live route check:** confirm in OpenRouter's Activity page that requests show the Google Vertex provider. The extension trusts the `provider` name that OpenRouter streams back. It treats "Google" as Vertex and "Google AI Studio" as not Vertex, and that mapping hasn't been confirmed against a live response yet.

## Limitations

- Gemini models have to send their reasoning details (thought signatures) back when they use tools. DevKit passes them through, but this has only been tested with mocks so far.
- The validator supports the subset of JSON Schema that DevKit uses, not the full specification.
- The task set measures tool use on developer tasks with exact answers. It doesn't measure writing quality.

## Results and reflection

_After the live run, note which model was more reliable, what kinds of invalid JSON appeared, whether the retry fixed them, and the latency and cost trade-off._

## Navigation

[← Session 01](../session-01/) · [Course home](../../README.md) · [Session 03 →](../session-03/)
