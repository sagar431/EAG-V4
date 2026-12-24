<p align="center">
  <img src="assets/banner.png" alt="The School of AI — EAG V4 Agentic AI Engineering: Build Agents. Deliver Reliably." width="100%" />
</p>

# EAG V4 — Agentic AI Engineering

**The School of AI · Engineering Agents Program · Agentic SDLC**

> **Build agents. Deliver reliably.**
>
> Engineer reliable agent systems, and use coding agents to build, verify, and deliver the software around them.

This repository is my learning portfolio for **EAG V4**. It contains session-wise assignments, implementation notes, tests, project evidence, and the final capstone review material. The work progresses from LLM foundations and custom agent harnesses to multi-agent systems, production deployment, and an independently verified Agentic SDLC release.

## Course at a Glance

| | |
|---|---|
| **Live sessions** | 20 |
| **Agent engineering and integrated practice** | 15 sessions |
| **Dedicated Agentic SDLC sessions** | 4 sessions |
| **Capstone demonstration and architecture review** | 1 session |
| **Main engineering project** | A customer-operations assistant with grounded answers, simulated integrations, and human approvals |
| **Delivery approach** | Specifications, coding-agent workstreams, pull requests, reviews, tests, decisions, and release evidence |
| **Course provider** | [The School of AI](https://theschoolof.ai/) |

## What I Will Learn to Build

- **Agentic harnesses:** The runtime behind an agent, including tool use, context and memory, task coordination, approvals, observability, and failure recovery.
- **Custom agent workflows:** Harnesses designed for my own workflows rather than only learning a particular framework.
- **Substantial applications with coding agents:** Requirements, architecture, coordinated implementation, integration, testing, and deployment—not isolated demos.
- **Reliable delivery:** Versioned specifications, acceptance criteria, task sets, traces, software tests, agent-behaviour evaluations, security checks, and release gates.
- **A complete capstone:** A working application with a reproducible demonstration, realistic tasks, failure handling, operating costs, and known limitations.

## The Continuous Engineering Project

The primary project is a **customer-operations assistant** that can:

- Answer invoice and customer-status enquiries using grounded information.
- Reconcile records across synthetic documents and simulated CRM, invoice, and ticketing APIs.
- Propose actions for human review instead of silently performing consequential operations.
- Respond to event triggers and produce reviewable outputs.
- Preserve task sets, traces, and versioned acceptance criteria as evidence.
- Compare success, latency, and cost against a baseline as capabilities are added.

For the Agentic SDLC section, the application may be a substantial end-to-end application of my own choice or one co-developed with TSAI. Both paths cover specifications, architecture, implementation, verification, and delivery.

---

## Curriculum and Progress

Status values: **Not started** · **In progress** · **Completed** · **Reviewed**

### Preparation — Before Session 01

- [ ] Watch the foundation recordings.
- [ ] Complete the developer setup checklist.
- [ ] Complete the readiness exercise.
- [ ] Run a starter model call and a small test.
- [ ] Identify Python, Node.js, frontend, HTTP/JSON, Git, or container gaps for the Session 02 recap.

Preparation topics include attention, embeddings, positional encoding, transformer architecture, pretraining, fine-tuning, alignment, model APIs, reasoning limits, and basic tool use.

### Part I — Agentic AI Engineering

Sessions 01–15 build the runtime and application incrementally while carrying specification, testing, and review habits through every lab.

| No. | Session | Assignment or project evidence | Folder | Status |
|---:|---|---|---|---|
| 01 | **Project Kickoff, Foundations & the SDLC Baseline** — neural networks, backpropagation, attention, multi-head attention, positional encoding, embeddings, and Agentic SDLC failure modes | **DevKit** — a Chrome side-panel extension with 155 local tools, Smart paste and right-click actions | [Session 01](sessions/session-01/) | Completed |
| 02 | **Modern LLM Internals, Model Behaviour & Structured Outputs** — tokenization, scaling laws, SFT, RLHF, DPO, the 2026 model landscape, reasoning limits, and structured outputs | **DevKit Agent** — Vertex Gemini (via OpenRouter) calls 27 DevKit tools, with streaming, schema-validated JSON, one retry and a 20-task two-model benchmark | [Session 02](sessions/session-02/) | In progress |
| 03 | **Developer Foundations & Your First Agent** — Python, Node.js, React/Vite, agency, tool ergonomics, and deterministic versus agentic designs | **DevKit Agent (agentic)** — reads the current page, fetches live JSON and runs background watches with notifications; full-history loop with visible Thought → tool call → result chain, 32 tools with schemas and actionable errors, exportable LLM logs | [Session 03](sessions/session-03/) | In progress |
| 04 | **MCP & Enterprise Integrations** — MCP architecture, JSON-RPC, stdio/SSE, tool discovery, authentication boundaries, and contract tests | An MCP server for a simulated CRM, invoice, or ticketing API, connected to the Session 03 agent with permissions, error handling, and contract tests | [Session 04](sessions/session-04/) | Not started |
| 05 | **Reasoning, Planning & Context Engineering** — decomposition, ReAct loops, typed decisions, fast paths, fallback, termination, context budgets, compaction, retrieval, and graph grounding | A controlled planner with measurable fallback and termination, a context policy, and memory/retrieval tests including a long-document task | [Session 05](sessions/session-05/) | Not started |
| 06 | **Durable Agent Runtimes & Human Approval** — persistent state, checkpoints, pause/resume, timeouts, idempotency, retries, compensation, and approved execution | A resumable workflow demonstrating retry-safe handling of simulated consequential actions | [Session 06](sessions/session-06/) | Not started |
| 07 | **Agent Evaluation & Error Analysis** — representative task sets, trajectories, failure classification, tool-use correctness, calibrated judges, and regression runs | An evaluation harness, labelled failure examples, and an improvement report | [Session 07](sessions/session-07/) | Not started |
| 08 | **Agent Security, Trust Boundaries & Containment** — prompt injection, tool poisoning, least privilege, sandboxing, controlled egress, secret isolation, and adversarial testing | A threat model, permission policy, and repeatable security tests | [Session 08](sessions/session-08/) | Not started |
| 09 | **Multi-Agent Orchestration & Shared State** — DAGs, ownership, delegation, parallel execution, conflict handling, checkpoints, handoffs, and dependency failures | An orchestrated workflow with evidence showing when multiple agents are justified against the single-agent baseline | [Session 09](sessions/session-09/) | Not started |
| 10 | **Browser & Desktop Automation in a Controlled Workflow** — Playwright/CDP, accessibility, screen interaction, perception checks, bounded actions, approvals, and UI recovery | One sandboxed browser or desktop task with documented success and failure cases | [Session 10](sessions/session-10/) | Not started |
| 11 | **Events, Channels & Voice Interaction** — webhooks, schedules, queues, deduplication, asynchronous responses, channel adapters, streaming, and interruption handling | An event-triggered workflow with a reviewable result and channel adapter, plus the bounded voice lab | [Session 11](sessions/session-11/) | Not started |
| 12 | **Observability, Model Routing & Agent Economics** — traces, replay, latency analysis, task-based routing, context/cache budgets, spend limits, and cost per success | A trace view and a benchmark covering success, latency, and cost | [Session 12](sessions/session-12/) | Not started |
| 13 | **Agent Interoperability, A2A & Harness Portability** — capability discovery, task contracts, lifecycle states, compatibility, cancellation, trust boundaries, and portable skills | A versioned inter-agent contract and a small portability demonstration | [Session 13](sessions/session-13/) | Not started |
| 14 | **Agentic Interfaces & Human Review** — asynchronous progress, evidence, approvals, corrections, failure states, and an A2UI/AG-UI integration | A human-review interface connected to the running project | [Session 14](sessions/session-14/) | Not started |
| 15 | **Production Deployment & Operational Readiness** — cloud deployment, secrets, persistent storage, workers, health checks, environment separation, rollback, and release gates | A deployed staging system, operating runbook, and release-readiness report | [Session 15](sessions/session-15/) | Not started |

### Part II — Agentic SDLC

Sessions 16–19 take a substantial end-to-end application through specifications, parallel coding agents, engineering control, independent verification, and release.

| No. | Session | Assignment or project evidence | Folder | Status |
|---:|---|---|---|---|
| 16 | **Specifications, Architecture & Delivery Planning** — executable specifications, API contracts, architecture decisions, milestones, acceptance criteria, issues, and scope control | A delivery plan, dependency graph, and traceable acceptance criteria | [Session 16](sessions/session-16/) | Not started |
| 17 | **Parallel Coding Agents & Integration** — scoped ownership, Git worktrees, branches, pull requests, handoffs, merge conflicts, and integration tests | An integrated feature delivered through reviewable parallel workstreams | [Session 17](sessions/session-17/) | Not started |
| 18 | **Engineering Control & Decision Governance** — project state, bugs, PRs, build results, blockers, approvals, proposed work items, and replanning | A project control view, decision history, and demonstrated recovery from a blocked workstream | [Session 18](sessions/session-18/) | Not started |
| 19 | **Independent Verification & Release** — unit, contract, integration, and end-to-end tests; independent review; CI gates; security review; deployment checks; and rollback | A release candidate with traceable evidence, regression results, and a maintenance handover | [Session 19](sessions/session-19/) | Not started |

### Part III — Capstone

| No. | Session | Assignment or project evidence | Folder | Status |
|---:|---|---|---|---|
| 20 | **Capstone Demonstration & Architecture Review** — demonstrate the complete system against its acceptance criteria and review architecture, success, recovery, security, latency, cost, and limitations | A reproducible demonstration and evidence-backed capstone review; no new instructional content | [Session 20](sessions/session-20/) | Not started |

---

## Repository Structure

Each session has its own folder so that assignments remain easy to find, run, review, and link from a pull request.

```text
EAG-V4/
├── README.md                 # Course overview, curriculum, and progress
├── assets/
│   └── banner.png            # Repository banner
└── sessions/
    ├── session-01/           # Foundations and SDLC baseline
    ├── session-02/           # LLM internals and structured outputs
    ├── session-03/           # First full-stack agent
    ├── session-04/           # MCP and enterprise integrations
    ├── session-05/           # Planning and context engineering
    ├── session-06/           # Durable runtime and human approval
    ├── session-07/           # Evaluation and error analysis
    ├── session-08/           # Security and containment
    ├── session-09/           # Multi-agent orchestration
    ├── session-10/           # Browser and desktop automation
    ├── session-11/           # Events, channels, and voice
    ├── session-12/           # Observability and agent economics
    ├── session-13/           # Interoperability and portability
    ├── session-14/           # Agentic interfaces and human review
    ├── session-15/           # Production deployment
    ├── session-16/           # Specifications and delivery planning
    ├── session-17/           # Parallel coding agents
    ├── session-18/           # Engineering control and governance
    ├── session-19/           # Independent verification and release
    └── session-20/           # Capstone demonstration and review
```

A session folder can grow the following structure as needed; not every assignment requires every directory:

```text
session-XX/
├── README.md       # Objective, implementation, setup, results, and reflection
├── src/            # Assignment source code
├── tests/          # Automated tests
├── evidence/       # Traces, benchmark results, screenshots, and reports
├── docs/           # Specifications, architecture decisions, and diagrams
└── notes/          # Session notes and learning reflections
```

## Working on an Assignment

1. Open the relevant session folder and update its objective, plan, and status.
2. Create a focused branch, for example:

   ```bash
   git switch -c session-01-kickoff
   ```

3. Implement the assignment in that session folder. Keep shared, evolving project code in one location rather than creating an unrelated copy for every session.
4. Add or update automated tests and record the exact commands needed to run them.
5. Save useful evidence: task sets, traces, acceptance results, screenshots, benchmark tables, failure examples, and architecture decisions.
6. Update the session README with setup instructions, results, limitations, and lessons learned.
7. Update the status table in this root README.
8. Review the diff, stage only the intended files, and commit:

   ```bash
   git add sessions/session-01
   git commit -m "Add Session 01 assignment and evidence"
   ```

9. Push the branch and open a pull request for review:

   ```bash
   git push -u origin session-01-kickoff
   ```

## Evidence and Evaluation

Software tests and agent-behaviour evaluations are kept distinct.

- **Software verification:** Unit, contract, integration, end-to-end, security, deployment, and rollback checks.
- **Agent evaluation:** Representative tasks, expected outcomes, trajectories, tool-use correctness, human-reviewed failure labels, and regression runs.
- **Operational evidence:** Traces, latency, token or model cost, cost per successful task, retries, fallbacks, and failure recovery.
- **Delivery evidence:** Requirements, acceptance criteria, issues, PRs, review findings, decisions, blockers, approvals, and release readiness.

Each substantial result should state what was measured, the dataset or task set used, the baseline, the command or procedure needed to reproduce it, and any limitations.

## Safety and Data Handling

- Use synthetic documents and simulated CRM, invoice, and ticketing data for course exercises.
- Never commit API keys, access tokens, credentials, private customer data, or local `.env` files.
- Keep consequential agent actions behind explicit approval gates.
- Treat documents, tool results, MCP servers, browser content, and other external inputs as untrusted.
- Record permissions, security tests, known risks, and recovery behaviour alongside the implementation.

## Capstone Review Package

The final review package will include:

- Requirements and traceable acceptance criteria
- Architecture and key decisions
- Source code and reproducible setup instructions
- Software tests and agent-behaviour evaluation results
- Security boundaries and permission policy
- Operating costs and latency measurements
- Failure recovery and rollback evidence
- Known limitations and maintenance handover
- A reproducible end-to-end demonstration

## Extension Areas

Framework comparisons, deeper graph-based retrieval, advanced voice, vision workflows, and agentic RL may be explored as extensions or capstone choices. They are outside the core 20-session curriculum.

---

**Program:** EAG V4 — Agentic AI Engineering / Agentic SDLC  
**Provider:** [The School of AI](https://theschoolof.ai/)  
**Core principle:** Build agents. Deliver reliably.
