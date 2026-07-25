# Architecture

OpenAGUI is a sidecar-style agent layer. It is designed to run beside a host
application and interact with it through narrow, explicit contracts.

## Deployment shapes

### Independent service

This is the cleanest production boundary. One OpenAGUI deployment can serve
web, mobile and internal clients while calling the host application's
authenticated APIs.

```text
frontend ──AG-UI──▶ openagui service ──tools──▶ application API
```

The application and agent can be deployed, scaled and rolled back separately.

### Mounted server route

Smaller applications can mount the generic handler in a Next.js Route Handler
or another server framework.

```text
frontend ──AG-UI──▶ /api/agent ──OpenAGUI──▶ domain services
```

This shares a deployment but preserves the code boundary. No agent execution
runs in a Client Component.

## Dependency direction

Dependencies point inward:

```text
React client ─┐
Next adapter ─┼─▶ server ─▶ AG-UI translation ─▶ core
Node server ──┘

host tools ────────────────────────────────────▶ core contracts
```

The core package has no knowledge of:

- routes or component trees;
- cookies or a particular authentication provider;
- tenant database schemas;
- application roles or navigation tabs;
- CSS, icons or design systems;
- a specific model vendor.

## Request lifecycle

1. A client sends a standard AG-UI `RunAgentInput`.
2. If enabled, the client captures fresh visible-page text and sends it through
   AG-UI `forwardedProps`.
3. The server adapter authenticates the request, constructs an
   application-owned context and validates the untrusted page context.
4. OpenAGUI maps host policy and optional per-step tool routing to a Vercel AI
   SDK 7 `ToolLoopAgent`.
5. AI SDK runs the model loop, schemas, tools, timeouts and approvals.
6. The small bridge maps AI SDK stream parts to official AG-UI events.
7. AG-UI encodes and streams those events to its standard clients.

OpenAGUI deliberately does not implement its own model abstraction, tool loop,
event format, SSE codec or browser-side agent state.

## Context channels

OpenAGUI keeps three kinds of context separate:

| Context | Source | Authority |
| --- | --- | --- |
| Authentication and tenant | Server session | Security boundary |
| Agent runtime context | Host application | Tool authorization and services |
| Page context | Browser-visible text | Untrusted model reference only |

Page context can help explain the current screen, but it cannot select a
tenant, grant a permission or authorize a tool.

## Host-owned context

OpenAGUI requires only stable identity fields. Everything else belongs to the
host:

```ts
type AgentContext = {
  actor: { id: string };
  tenantId: string;
  services?: unknown;
  [key: string]: unknown;
};
```

This allows the same runtime to work with Supabase, Auth.js, Clerk, custom
sessions, REST services or direct domain functions.
