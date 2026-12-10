# Session 10 — Browser & Desktop Automation in a Controlled Workflow

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Use browser or desktop automation where APIs are insufficient, while keeping perception, actions, approvals, and recovery bounded and testable.

## Core Topics

- Playwright, CDP, accessibility, and screen-based interaction
- Perception checks before acting
- Bounded action spaces
- Approval for sensitive steps
- Recovery from UI changes
- Success and failure cases in a sandbox

## Assignment and Deliverables

- [ ] Implement one sandboxed browser or desktop task.
- [ ] Use Playwright/CDP, accessibility, or screen interaction as appropriate.
- [ ] Verify page or application state before each consequential step.
- [ ] Bound navigation, retries, and available actions.
- [ ] Require approval for sensitive steps.
- [ ] Handle expected UI changes or missing elements.
- [ ] Document both a successful run and a failure or recovery case.

## Implementation Notes

_Document the sandbox, target workflow, perception checks, action limits, approval boundary, setup, and run commands here._

## Verification and Evidence

- [ ] The task does not operate on production accounts or real customer data.
- [ ] Sensitive actions cannot execute without approval.
- [ ] Stale or unexpected UI state is detected.
- [ ] Recovery is bounded and produces a useful final state.
- [ ] Screenshots, traces, and success/failure results are saved or linked.
- [ ] Automated tests use a controlled target environment.

## Results and Reflection

_Record perception failures, UI fragility, recovery behaviour, safety boundaries, limitations, and next improvements._

## Navigation

[← Session 09](../session-09/) · [Course home](../../README.md) · [Session 11 →](../session-11/)
