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

## Remote connectors

Remote MCP and OpenAPI connectors are intentionally outside the `0.1` core.
An optional connector package must implement URL allow-listing or SSRF
protection, DNS/IP validation, redirect policy, timeouts, response limits,
secret encryption and tenant-scoped storage.
