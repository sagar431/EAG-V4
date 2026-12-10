# Session 06 — Durable Agent Runtimes & Human Approval

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Build an execution harness that survives interruption and keeps proposed actions separate from approved, consequential execution.

## Core Topics

- Persistent state and checkpoints
- Pause, resume, timeouts, and interrupted-run recovery
- Idempotency and retry-safe operations
- Compensation for partially completed workflows
- Separating proposed actions from approved execution
- Human approval and audit records

## Assignment and Deliverables

- [ ] Persist workflow state and checkpoints.
- [ ] Support pause, resume, and timeout handling.
- [ ] Make consequential simulated actions idempotent.
- [ ] Separate action proposals from execution.
- [ ] Add an explicit human approval gate.
- [ ] Demonstrate safe recovery after an interrupted run.
- [ ] Add compensation or a documented recovery strategy for partial completion.

## Implementation Notes

_Document the state model, checkpoint format, idempotency keys, approval flow, recovery procedure, and run commands here._

## Verification and Evidence

- [ ] A paused workflow resumes without repeating completed side effects.
- [ ] Retries do not duplicate the simulated consequential action.
- [ ] Rejected proposals are never executed.
- [ ] Interrupted runs can be recovered using documented steps.
- [ ] Tests cover timeout, retry, approval, rejection, and recovery paths.
- [ ] Traces show the proposal, approval, execution, and final state.

## Results and Reflection

_Record recovery behaviour, duplicate-prevention evidence, approval trade-offs, limitations, and unresolved failure cases._

## Navigation

[← Session 05](../session-05/) · [Course home](../../README.md) · [Session 07 →](../session-07/)
