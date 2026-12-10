# Session 09 — Multi-Agent Orchestration & Shared State

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Design an orchestrated multi-agent workflow with explicit ownership and shared-state rules, then compare it against the single-agent baseline to determine whether the added complexity is justified.

## Core Topics

- DAGs, ownership, delegation, and parallel execution
- Shared-state conflicts and concurrency control
- Dependency failures and checkpoints
- Handoffs and recovery
- Comparing multi-agent and single-agent workflows

## Assignment and Deliverables

- [ ] Define the workflow DAG, agent roles, and ownership boundaries.
- [ ] Implement delegation and at least one parallel branch where useful.
- [ ] Define shared-state access and conflict handling.
- [ ] Add checkpoints, handoffs, and dependency-failure recovery.
- [ ] Compare the workflow with the single-agent baseline on equivalent tasks.
- [ ] Record when multiple agents are justified and when they are not.

## Implementation Notes

_Document the DAG, role contracts, state model, scheduling, failure handling, baseline, and run commands here._

## Verification and Evidence

- [ ] Parallel branches do not silently overwrite shared state.
- [ ] Dependency failures produce a defined recovery or terminal state.
- [ ] Checkpoints and handoffs preserve the information required downstream.
- [ ] Single-agent and multi-agent runs use comparable tasks and success criteria.
- [ ] Success, latency, cost, and operational complexity are compared.
- [ ] Traces and failure cases are saved or linked.

## Results and Reflection

_Summarize whether multiple agents improved the result, the cost of coordination, observed failures, and the recommended design._

## Navigation

[← Session 08](../session-08/) · [Course home](../../README.md) · [Session 10 →](../session-10/)
