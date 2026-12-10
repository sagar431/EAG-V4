# Session 02 — Modern LLM Internals, Model Behaviour & Structured Outputs

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Understand modern tokenization, scaling, alignment, and model behaviour. Make model outputs more reliable through model selection, streaming, and schema-validated structured outputs.

## Core Topics

- Tokenization deep dive: BPE and SentencePiece
- Scaling laws and compute-optimal training
- SFT, RLHF, and DPO for alignment
- The 2026 model landscape: reasoning, multimodal, and local models
- Reasoning limits and model selection
- Schema validation and structured outputs
- Scoring model choices against the baseline task set

## Assignment and Deliverables

- [ ] Enhance the Session 01 Chrome extension with Gemini Flash or Claude Haiku.
- [ ] Add streaming responses.
- [ ] Add schema-validated JSON output.
- [ ] Handle malformed or invalid model output safely.
- [ ] Run the baseline task set and record the results.
- [ ] Compare the selected model against the Session 01 baseline using explicit criteria.

## Implementation Notes

_Document the selected model, rationale, output schema, streaming design, error handling, and exact run commands here._

## Verification and Evidence

- [ ] Valid responses conform to the declared schema.
- [ ] Invalid responses are rejected, repaired, or surfaced without crashing.
- [ ] Streaming behaviour works in the extension UI.
- [ ] Baseline and enhanced results use the same task set or document any difference.
- [ ] Success, latency, and relevant cost observations are recorded.
- [ ] Tests and representative output examples are saved or linked.

## Results and Reflection

_Summarize model-choice trade-offs, validation failures, measured results, limitations, and open questions._

## Navigation

[← Session 01](../session-01/) · [Course home](../../README.md) · [Session 03 →](../session-03/)
