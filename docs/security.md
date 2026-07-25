# Security

OpenAGUI treats models as untrusted decision makers. The model may propose an
action, but application code controls whether that action is visible,
authorized, approved and executed.

## Tool risk

- `read`: may execute immediately after authorization.
- `write`: requires human approval.
- `external`: requires human approval even if the remote tool claims to be
  read-only.

The runtime re-runs `authorize` immediately before approved execution.

## Approval integrity

OpenAGUI uses AI SDK 7's agent-level tool approval policies and opt-in
HMAC-signed approvals. It does not maintain a second approval-token format.
The host still authenticates each resumed request and OpenAGUI re-applies host
authorization before execution.

Signed approvals provide integrity, not confidentiality. Do not include
credentials or secret tool results in approval payloads.

## Service boundary

- Keep model, connector and database credentials in the runtime service.
- Authenticate every run at the server boundary.
- Construct tenant context from the authenticated session, not an untrusted
  browser field.
- Scope every host tool to the resolved tenant.
- Return intentional result shapes rather than raw database rows.
- Audit tool request, approval and execution outcomes.

## Page context

Page context is untrusted browser input. The built-in parser enforces a size
limit, normalizes single-line metadata and wraps visible text in a clearly
marked data boundary. The default capture omits form controls, hidden content,
the agent interface and elements under `data-openagui-private`.

Do not place authentication state, credentials or private records in page
context. Server-side tool authorization must never depend on it.

## Remote connectors

Remote MCP and OpenAPI connectors are intentionally outside the `0.1` core.
An optional connector package must implement URL allow-listing or SSRF
protection, DNS/IP validation, redirect policy, timeouts, response limits,
secret encryption and tenant-scoped storage.
