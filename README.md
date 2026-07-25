# OpenAGUI

**A lean, standalone agent runtime that operates alongside your application—not inside its frontend.**

OpenAGUI is an independent integration project built on the
[AG-UI protocol](https://docs.ag-ui.com/). It does not replace or fork AG-UI.

> The packages are source-ready in this repository. Publishing them to npm is
> a separate release step.

OpenAGUI gives an existing product a secure, tool-using AI agent without
turning the product frontend into the agent runtime. The application remains
the application. OpenAGUI runs in parallel as an independently deployable
service and communicates with any compatible client through the open AG-UI
protocol.

```text
┌─────────────────────┐        AG-UI         ┌─────────────────────┐
│ Application         │ ◀──────────────────▶ │ OpenAGUI runtime    │
│                     │   typed event stream │                     │
│ Web, mobile, React  │                      │ Models, tools,      │
│ or another client   │                      │ policy, approvals   │
└─────────────────────┘                      └──────────┬──────────┘
                                                       │
                                            ┌──────────▼──────────┐
                                            │ Application APIs    │
                                            │ and domain services │
                                            └─────────────────────┘
```

## Why this boundary matters

- **Parallel:** deploy the agent beside the app or mount it behind one thin
  server route.
- **Decoupled:** core packages do not import Next.js, React, Supabase, an auth
  provider, or a design system.
- **Backend-controlled:** model credentials, authorization and tool execution
  never move into the browser.
- **Replaceable:** upgrade, move or disable the runtime without restructuring
  the application.
- **Lean:** the repository contains the runtime boundary and small adapters,
  not a copied product codebase.

## Packages

| Package | Responsibility |
| --- | --- |
| `@openagui/core` | Thin policy layer over Vercel AI SDK 7 agents and tools |
| `@openagui/ag-ui` | Small bridge using official AG-UI types and encoders |
| `@openagui/server` | Framework-agnostic Web `Request → Response` handler |
| `@openagui/next` | Thin Next.js App Router adapter |
| `@openagui/react` | Optional headless React hook |

The Next.js and React packages are adapters. They are not dependencies of the
runtime. Vercel AI SDK 7 owns the model loop, tool execution, approval
mechanics, timeouts and provider integration. AG-UI owns the public event
protocol, validation, encoding and client state. OpenAGUI does not replace
either project.

## Fresh page context

The optional browser capture reads only visible text immediately before each
run. The server validates and clamps it, then injects it as untrusted reference
data—not as authority or instructions.

```tsx
const { send, status } = useOpenAGUI({
  endpoint: "/api/agent",
  pageContext: true,
  forwardedProps: () => ({ workspaceId: getActiveWorkspaceId() }),
});
```

Mark the agent UI with `data-openagui-root` and sensitive application regions
with `data-openagui-private` so they are never captured.

## Reliable tool harness

OpenAGUI adds application-safe defaults around AI SDK 7:

- native tool calls instead of narrated schemas or JSON;
- current-run tool results as the authority for completed actions;
- no automatic retry after a denied tool;
- per-step `routeTools` for smaller, more reliable tool menus;
- serialized client runs and batched AG-UI approvals.

The underlying loop, strict schemas, `prepareStep`, tool execution and signed
approval validation still come from Vercel AI SDK 7.

## Runtime

```ts
import { createAgent, defineTool } from "@openagui/core";
import { createOpenAGUIHandler } from "@openagui/server";

const agent = createAgent({
  model: () => getLanguageModel(),
  instructions: ({ tenantId }) =>
    `You are the operations assistant for tenant ${tenantId}.`,
  tools: [
    defineTool({
      name: "customers.search",
      description: "Search customers in the current tenant.",
      inputSchema: customerSearchSchema,
      risk: "read",
      authorize: ({ context }) => context.actor.permissions.includes("customers.read"),
      execute: ({ input, context }) =>
        context.services.customers.search(context.tenantId, input),
    }),
  ],
});

export const handleAgentRequest = createOpenAGUIHandler(agent, {
  resolveContext: authenticateRequest,
});
```

`model` is lazy so importing a route during a framework build does not require
runtime environment variables.

## Next.js

```ts
// app/api/agent/route.ts
import { createNextHandler } from "@openagui/next";
import { agent, authenticateRequest } from "@/lib/agent";

export const runtime = "nodejs";
export const POST = createNextHandler(agent, {
  resolveContext: authenticateRequest,
});
```

The same `agent` can instead be hosted as a standalone Node service. The
frontend only knows the endpoint.

## Status

OpenAGUI is an early extraction of a production architecture. Version `0.2`
adds fresh page context, reliable run coordination and generic tool-routing
hooks while preserving the smallest useful boundary. Product-specific tools,
branded widgets, database schemas and connector marketplaces do not belong in
the core repository.

Read [Architecture](./docs/architecture.md),
[Page context](./docs/page-context.md),
[Tool harness](./docs/tool-harness.md),
[Security](./docs/security.md), and [Design principles](./docs/principles.md).

## Development

```bash
pnpm install
pnpm check
```

Node.js 22 or later is required by Vercel AI SDK 7.

## License

MIT
