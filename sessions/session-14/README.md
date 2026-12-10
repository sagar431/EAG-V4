# Session 14 — Agentic Interfaces & Human Review

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Design a usable interface around asynchronous agent work so that people can inspect progress and evidence, approve or correct actions, and understand failures.

## Core Topics

- Asynchronous progress and long-running states
- Evidence display and action proposals
- Human approvals and corrections
- Failure and recovery states
- A focused A2UI/AG-UI integration
- Accessible, reviewable interaction design

## Assignment and Deliverables

- [ ] Connect a human-review interface to the running project.
- [ ] Show queued, running, waiting-for-approval, completed, and failed states.
- [ ] Display relevant evidence and proposed actions.
- [ ] Support approval, rejection, and correction flows.
- [ ] Integrate A2UI or AG-UI in a focused use case.
- [ ] Preserve an audit trail of reviewer decisions.
- [ ] Handle disconnected or stale asynchronous updates.

## Implementation Notes

_Document the UI architecture, event/update protocol, review states, evidence model, accessibility decisions, and run commands here._

## Verification and Evidence

- [ ] A reviewer can understand what the agent did and why approval is needed.
- [ ] Approval, rejection, and correction reach the running workflow correctly.
- [ ] Failure states provide useful recovery information.
- [ ] Asynchronous updates do not silently overwrite newer state.
- [ ] Keyboard and accessibility behaviour is checked for the implemented flow.
- [ ] UI tests, screenshots, and an end-to-end demonstration are saved or linked.

## Results and Reflection

_Record usability findings, review-flow trade-offs, accessibility limitations, failure states, and improvements._

## Navigation

[← Session 13](../session-13/) · [Course home](../../README.md) · [Session 15 →](../session-15/)
