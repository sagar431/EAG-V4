# Session 05 — Reasoning, Planning & Context Engineering

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Implement a controlled planner with measurable fallback and termination behaviour, and design a context policy that decides what an agent retains, retrieves, compacts, or forgets.

## Core Topics

- Task decomposition and ReAct-style loops
- Typed decisions and deterministic fast paths
- Uncertainty checks, model fallback, and stop conditions
- Context budgets, compaction, and tool-result trimming
- Provenance and retention policies
- Retrieval and graph-based grounding through a small example

## Assignment and Deliverables

- [ ] Implement a controlled planner with explicit states and typed decisions.
- [ ] Add deterministic fast paths where a model is unnecessary.
- [ ] Add uncertainty checks, fallback, and bounded termination.
- [ ] Define and implement a context policy.
- [ ] Preserve provenance for grounded answers.
- [ ] Add memory and retrieval tests, including a long-document task.

## Implementation Notes

_Document the planner states, transition rules, fallback policy, context budget, retrieval design, and run commands here._

## Verification and Evidence

- [ ] The planner stops within documented limits.
- [ ] Fallback activates under the intended conditions.
- [ ] Context compaction and trimming preserve required provenance.
- [ ] Retrieval tests include a document that exceeds the normal context budget.
- [ ] Deterministic behaviour is tested separately from model-dependent behaviour.
- [ ] Success, failure, and termination examples are saved with traces.

## Results and Reflection

_Report fallback and termination measurements, long-document results, failure modes, limitations, and context-policy trade-offs._

## Navigation

[← Session 04](../session-04/) · [Course home](../../README.md) · [Session 06 →](../session-06/)
