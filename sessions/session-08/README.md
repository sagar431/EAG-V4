# Session 08 — Agent Security, Trust Boundaries & Containment

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Threat-model the agent system and apply least privilege, containment, secret isolation, and approval gates. Test the controls with repeatable adversarial cases.

## Core Topics

- Prompt injection and tool poisoning
- Trust boundaries across documents, MCP, browser, and desktop inputs
- Least privilege and sandboxing
- Controlled egress and secret isolation
- Approval gates for sensitive operations
- Repeatable adversarial security tests

## Assignment and Deliverables

- [ ] Create a threat model covering assets, inputs, trust boundaries, attackers, and consequences.
- [ ] Define a permission policy for tools and sensitive actions.
- [ ] Apply sandboxing, controlled egress, and secret isolation where appropriate.
- [ ] Add adversarial cases for direct and indirect prompt injection.
- [ ] Include tool-poisoning and untrusted-document cases.
- [ ] Verify that approval gates cannot be bypassed by model output.
- [ ] Document residual risks and operating limitations.

## Implementation Notes

_Document the threat model, permission policy, sandbox boundaries, secret handling, test setup, and run commands here._

## Verification and Evidence

- [ ] Security tests are repeatable and distinguish prevented, detected, and accepted risks.
- [ ] Injected instructions cannot authorize consequential actions.
- [ ] Tools receive only the permissions and secrets they require.
- [ ] Sensitive actions still require approval when inputs are adversarial.
- [ ] Test inputs, expected outcomes, actual outcomes, and traces are recorded.
- [ ] No real credentials or private data are included in evidence.

## Results and Reflection

_Report blocked and successful attacks, control gaps, residual risks, limitations, and prioritized remediations._

## Navigation

[← Session 07](../session-07/) · [Course home](../../README.md) · [Session 09 →](../session-09/)
