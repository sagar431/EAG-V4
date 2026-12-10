# Session 15 — Production Deployment & Operational Readiness

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Deploy the agent application to one reference cloud environment and demonstrate that secrets, storage, workers, health checks, environments, rollback, and release gates are operationally controlled.

## Core Topics

- Reference cloud deployment
- Secret and persistent-storage configuration
- Background workers and health checks
- Environment separation
- Rollback and release readiness
- Evaluation, security, and operating-limit gates

## Assignment and Deliverables

- [ ] Deploy a staging system to the reference cloud environment.
- [ ] Configure secrets and persistent storage without committing credentials.
- [ ] Run required workers and health checks.
- [ ] Separate staging configuration from local and production configuration.
- [ ] Define and test a rollback procedure.
- [ ] Gate release on evaluations, security checks, and operating limits.
- [ ] Write an operating runbook and release-readiness report.

## Implementation Notes

_Document the cloud architecture, deployment steps, environment variables by name only, worker model, health checks, and rollback commands here._

## Verification and Evidence

- [ ] A clean staging deployment follows the documented runbook.
- [ ] Health checks distinguish application and dependency failures.
- [ ] Persistent state survives the intended restart or deployment lifecycle.
- [ ] Secrets are absent from source, logs, screenshots, and evidence.
- [ ] Evaluation and security gates produce recorded pass/fail results.
- [ ] Rollback is demonstrated or its unverified parts are explicitly identified.
- [ ] Staging URL or demonstration, runbook, and readiness report are linked.

## Results and Reflection

_Record deployment issues, operating limits, cost observations, rollback results, known risks, and remaining production gaps._

## Navigation

[← Session 14](../session-14/) · [Course home](../../README.md) · [Session 16 →](../session-16/)
