# LearnX AI Command Centre — MCP server

Lets any AI assistant that speaks the **Model Context Protocol** (Claude, a GLM agent, your own bot) do LearnX work
through the Command Centre, with exactly the same rules as the Canvas:

> The agent **captures, asks, prepares and previews**. Only the **person approves**: in their AI client (form
> elicitation) or on the LearnX approval page with their OTP (URL elicitation / approval link). There is no approve
> tool, and the OTP never passes through the AI client or the model.

## Run
```bash
node bin/learnx-mcp.js                                  # stdio, as School Admin
LEARNX_USER=priya LEARNX_APPROVAL_PORT=8787 node bin/learnx-mcp.js   # stdio + approval pages on :8787
cd ../engine && npm start                               # Streamable HTTP: /mcp (staff, Bearer) and /mcp/public (visitor)
npm test                                                # 16 protocol + safety tests (M01–M16)
npm run conformance                                     # official MCP Python SDK client: 51 checks
```
Demo tokens for `/mcp`: `demo-admin`, `demo-principal`, `demo-priya`, `demo-rao`, `demo-parent`.
Demo OTPs: School Admin 482910 · Principal 111222 · Accountant 246810 · Visitor 777777.
Client configuration examples: `examples/claude_desktop_config.json`.

## Protocol
| | |
|---|---|
| Eras | handshake (`initialize`): 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05 · stateless 2026-07-28 (`server/discover`, per-request `_meta`, `InputRequiredResult`) |
| Transports | stdio (newline-delimited JSON-RPC) · Streamable HTTP (JSON, or SSE when a handshake-era call needs elicitation) |
| Capabilities | tools, resources (+ templates), prompts, logging |
| Elicitation | form = non-sensitive confirmation; url = LearnX approval page with OTP; fallback = approval link in the tool result |

## Tools
Core: `learnx_do`, `learnx_answer`, `learnx_change_preview`, `learnx_submit_for_approval`, `learnx_run`, `learnx_work_order`,
`learnx_cancel`, `learnx_undo`, `learnx_approvals_inbox`, `learnx_review_request`.
Plus one typed tool per registry command the user may use (e.g. `create_expense`, `generate_document`, `submit_enquiry`),
generated from `kit/registry` — a new command definition becomes an MCP tool automatically once its connector is GREEN.

## Resources and prompts
`learnx://guide`, `learnx://me`, `learnx://commands`, `learnx://runs`, `learnx://runs/{id}`, `learnx://runs/{id}/work-order`
(A4 HTML), `learnx://runs/{id}/proof`, `learnx://conversations/{id}`, `learnx://admissions` (visitor).
Prompts: `learnx_operator`, `daily_briefing`, `fee_recovery`, `record_expense`, `admission_help` (visitor).

## Production notes
Replace demo tokens with LearnX OAuth (the MCP authorization spec: protected-resource metadata + bearer tokens);
the token decides the user, never a tool argument. Real OTP delivery by SMS; approval links are one-time and expire
with the preview (15 minutes).
