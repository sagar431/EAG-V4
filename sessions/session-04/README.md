# Session 04 — MCP & Enterprise Integrations

**Phase:** Part I — Agentic AI Engineering  
**Status:** Not started

## Objective

Use the Model Context Protocol to connect the agent to a simulated enterprise system with explicit permissions, robust error handling, and contract tests.

## Core Topics

- The journey from LLMs and function calling to agentic AI and MCP
- MCP server and client architecture
- stdio and SSE transports; JSON-RPC
- Tool registration, discovery, invocation, and results
- Building MCP servers in Python and TypeScript
- Authentication boundaries, credentials, API failures, and contract tests
- Deferred tool loading and dynamic discovery

## Assignment and Deliverables

- [ ] Build an MCP server for a simulated CRM, invoice store, or ticketing API.
- [ ] Connect it to the Session 03 agent.
- [ ] Define explicit permissions for each exposed tool.
- [ ] Validate tool arguments and normalize API results and errors.
- [ ] Keep credentials outside source control.
- [ ] Add contract tests for the server and client boundary.
- [ ] Demonstrate tool discovery and invocation.

## Implementation Notes

_Document the selected transport, server/client architecture, tool schemas, permission model, setup, and run commands here._

## Verification and Evidence

- [ ] Contract tests cover successful calls, invalid inputs, permission denials, and API failures.
- [ ] The agent can discover and invoke the intended tools.
- [ ] Unauthorized operations are rejected.
- [ ] Failures produce useful results without exposing secrets.
- [ ] Test output, traces, and a demonstration are saved or linked.

## Results and Reflection

_Record integration issues, security boundaries, contract decisions, limitations, and possible improvements._

## Navigation

[← Session 03](../session-03/) · [Course home](../../README.md) · [Session 05 →](../session-05/)
