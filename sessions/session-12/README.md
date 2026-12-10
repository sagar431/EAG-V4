# Session 12 — Observability, Model Routing & Agent Economics

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Instrument the system across models, tools, and agents; replay failures; route models by task needs; and compare the economics of successful task completion.

## Core Topics

- Traces across tools and agents
- Failure replay and latency investigation
- Model routing by task requirements
- Context and cache budgets
- Spend limits and cost controls
- Cost per successful task

## Assignment and Deliverables

- [ ] Add traces covering model calls, tools, agents, approvals, and failures.
- [ ] Build a trace view for inspecting a run.
- [ ] Replay at least one recorded failure.
- [ ] Route tasks to models using explicit requirements or rules.
- [ ] Add context, cache, and spend controls.
- [ ] Benchmark success, latency, and cost against the existing baseline.
- [ ] Report cost per successful task, not only cost per model call.

## Implementation Notes

_Document trace fields, correlation IDs, replay method, routing rules, budgets, benchmark design, and run commands here._

## Verification and Evidence

- [ ] A run can be followed end to end from its trace.
- [ ] Sensitive values are redacted from telemetry.
- [ ] Replay reproduces the selected failure or documents why it cannot.
- [ ] Routing decisions and model choices are visible.
- [ ] Spend limits are tested.
- [ ] The benchmark states its task set, baseline, sample size, and limitations.
- [ ] Success, latency, and cost results are saved or linked.

## Results and Reflection

_Summarize bottlenecks, routing trade-offs, cost drivers, measured improvements, regressions, and operating recommendations._

## Navigation

[← Session 11](../session-11/) · [Course home](../../README.md) · [Session 13 →](../session-13/)
