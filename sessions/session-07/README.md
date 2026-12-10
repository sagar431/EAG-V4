# Session 07 — Agent Evaluation & Error Analysis

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Create a repeatable evaluation harness, inspect agent trajectories, classify failures, and measure whether prompt, context, or memory changes actually improve the system.

## Core Topics

- Representative task sets and expected outcomes
- Trajectory inspection and failure classification
- Task success and tool-use correctness
- Judge rubrics calibrated against human review
- Regression runs for prompt, context, and memory changes
- Separating agent evaluations from software tests

## Assignment and Deliverables

- [ ] Build an evaluation harness for the customer-operations assistant.
- [ ] Create a representative, versioned task set.
- [ ] Define task-success and tool-use correctness measures.
- [ ] Inspect trajectories and label failure examples.
- [ ] Calibrate any judge rubric against human review.
- [ ] Compare at least one prompt, context, or memory change against a baseline.
- [ ] Write an improvement report with reproducible results.

## Implementation Notes

_Document the task schema, runner, scoring method, judge rubric, baseline, and run commands here._

## Verification and Evidence

- [ ] Evaluation runs are repeatable and record their configuration.
- [ ] Software tests remain separate from agent-behaviour scores.
- [ ] Failure examples include human-reviewed labels and trajectory evidence.
- [ ] Judge agreement or disagreement with human review is documented.
- [ ] Baseline and changed configurations use comparable tasks.
- [ ] Success, latency, cost, and regressions are reported where relevant.

## Results and Reflection

_Summarize the most important failure categories, measured improvements, regressions, judge limitations, and next actions._

## Navigation

[← Session 06](../session-06/) · [Course home](../../README.md) · [Session 08 →](../session-08/)
