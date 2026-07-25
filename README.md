# OpenAGUI

## The sidecar runtime for page-aware, tool-using application agents

Add an agent to an existing product without turning the frontend into an agent
framework. OpenAGUI runs alongside the application as an independent runtime,
receives only the page context you permit, executes server-authorized tools and
streams every interaction through AG-UI.

```text
┌──────────────────────────┐       AG-UI       ┌──────────────────────────┐
│ Your application         │ ◀───────────────▶ │ OpenAGUI sidecar         │
│                          │  events + context │                          │
│ Web, mobile, Next.js or  │                  │ AI SDK 7 agent loop      │
│ any AG-UI client         │                  │ policy + approvals       │
└──────────────────────────┘                  └────────────┬─────────────┘
                                                         │ authorized tools
                                            ┌────────────▼─────────────┐
                                            │ Your APIs and services   │
                                            └──────────────────────────┘
```

The application stays the application. The agent becomes a separately
deployable, replaceable and auditable capability.

## What is different

### 1. Agent-as-a-sidecar

Agent execution does not live in a React component or depend on the frontend
codebase. Run OpenAGUI as its own service, or mount the same boundary behind
one thin server route while the product is small. Move it later without
changing the client protocol.

### 2. Controlled page awareness

OpenAGUI captures fresh visible-page text immediately before a run. Private
regions, form controls, hidden content and the agent UI are excluded. The
server validates, limits and injects the result as untrusted reference data,
never as authentication or authority.

### 3. A reliable action harness

The harness closes the gap between “the model produced a tool call” and “the
application can safely trust the outcome”:

- tool schemas remain private protocol data;
- application facts come from read tools instead of model invention;
- per-step routing exposes only the relevant tools;
- success can be claimed only after a current-run tool result;
- writes and external calls use signed human approvals;
- denied actions are not silently retried;
- client runs and multi-tool approvals are serialized.

### 4. Standards-native, intentionally thin

OpenAGUI does not invent another model loop or wire protocol. Vercel AI SDK 7
owns agents, tool execution, schemas, step control and signed approvals. AG-UI
owns events, encoding and client state. OpenAGUI supplies the missing
application boundary: context policy, authorization, tool risk and small
framework adapters.

## One request, end to end

```text
user request
    │
    ├─ client captures permitted visible context
    │
    ├─ AG-UI sends the run to OpenAGUI
    │
    ├─ server authenticates actor + tenant
    │
    ├─ harness selects the relevant tools
    │
    ├─ AI SDK 7 runs the tool loop
    │     ├─ read → authorize → execute
    │     └─ write/external → signed approval → re-authorize → execute
    │
    └─ AG-UI streams text, tool state, results and interrupts
```

The browser can suggest context. It cannot grant permissions, choose a tenant
or execute a privileged action.

## Quick start

Define application-owned context and tools in the runtime:

```ts
import { createAgent, defineTool } from "@openagui/core";
import { createOpenAGUIHandler } from "@openagui/server";

const approvalSecret = process.env.OPENAGUI_APPROVAL_SECRET;
if (!approvalSecret) throw new Error("OPENAGUI_APPROVAL_SECRET is required");

const agent = createAgent({
  model: () => getLanguageModel(),
  instructions: ({ tenantId }) =>
    `You are the operations assistant for tenant ${tenantId}.`,
  tools: [
    defineTool({
      name: "customers_search",
      description: "Search customers in the current tenant.",
      inputSchema: customerSearchSchema,
      risk: "read",
      strict: true,
      authorize: ({ context }) =>
        context.actor.permissions.includes("customers.read"),
      execute: ({ input, context }) =>
        context.services.customers.search(context.tenantId, input),
    }),
    defineTool({
      name: "customers_update",
      description: "Update a customer after user approval.",
      inputSchema: customerUpdateSchema,
      risk: "write",
      strict: true,
      authorize: ({ context }) =>
        context.actor.permissions.includes("customers.write"),
      execute: ({ input, context }) =>
        context.services.customers.update(context.tenantId, input),
    }),
  ],
  approvalSecret,
});

export const handleAgentRequest = createOpenAGUIHandler(agent, {
  resolveContext: authenticateRequest,
});
```

Connect a page-aware client:

```tsx
import { useOpenAGUI } from "@openagui/react";

function AgentPanel() {
  const agent = useOpenAGUI({
    endpoint: "/api/agent",
    pageContext: true,
    forwardedProps: () => ({
      workspaceId: getActiveWorkspaceId(),
    }),
  });

  // Render agent.messages, agent.toolCalls and agent.interrupts
  // with your own interface or AG-UI-compatible components.
  return <YourAgentUI agent={agent} />;
}
```

Mark boundaries explicitly:

```tsx
<main>
  <section>Context the agent may see</section>
  <section data-openagui-private>Sensitive content</section>
  <aside data-openagui-root>{/* agent interface */}</aside>
</main>
```

The model and tool credentials remain on the server.

## Route large tool registries

Applications with many tools can choose the relevant subset before every AI
SDK step:

```ts
const agent = createAgent({
  // model, instructions and tools...
  routeTools: ({ messages, availableTools, stepNumber }) => {
    const recent = JSON.stringify(messages.slice(-8)).toLowerCase();
    const activeTools = recent.includes("campaign")
      ? availableTools.filter((name) => name.startsWith("campaign_"))
      : availableTools.filter((name) => name.startsWith("workspace_"));

    return {
      activeTools,
      ...(stepNumber === 0 && recent.includes("launch it")
        ? {
            toolChoice: {
              type: "tool",
              toolName: "campaign_launch",
            },
          }
        : {}),
    };
  },
});
```

OpenAGUI validates routed tool names and hands the selection to AI SDK 7
`prepareStep` and `activeTools`. Product-specific routing stays in the host
application.

## Deploy it your way

### Independent service

```text
frontend ──AG-UI──▶ OpenAGUI service ──tools──▶ application API
```

The cleanest boundary: deploy, scale and roll back the agent independently.

### Thin Next.js route

```ts
// app/api/agent/route.ts
import { createNextHandler } from "@openagui/next";
import { agent, authenticateRequest } from "@/lib/agent";

export const runtime = "nodejs";
export const POST = createNextHandler(agent, {
  resolveContext: authenticateRequest,
});
```

This shares a deployment without coupling agent execution to the frontend.

## Packages

| Package | Responsibility |
| --- | --- |
| `@openagui/core` | Host policy over AI SDK 7 agents and tools |
| `@openagui/ag-ui` | AI SDK 7 to AG-UI event bridge |
| `@openagui/server` | Framework-agnostic Web `Request → Response` handler |
| `@openagui/next` | Thin Next.js App Router adapter |
| `@openagui/react` | Optional headless React harness and page capture |

The core package does not import Next.js, React, Supabase, an authentication
provider, a database client or a design system.

## Project status

OpenAGUI `0.2` is a source-ready extraction of an architecture operating in a
production application. npm publication is a separate release step.

OpenAGUI is an independent integration project built on the
[AG-UI protocol](https://docs.ag-ui.com/) and
[Vercel AI SDK](https://ai-sdk.dev/). It does not replace or fork either
project.

Product-specific tools, branded widgets, database schemas and connector
marketplaces intentionally remain outside the core repository.

## Documentation

- [Architecture](./docs/architecture.md)
- [Page context](./docs/page-context.md)
- [Tool harness](./docs/tool-harness.md)
- [Security model](./docs/security.md)
- [Design principles](./docs/principles.md)
- [Changelog](./CHANGELOG.md)

## Development

```bash
pnpm install
pnpm check
```

Node.js 22 or later is required by Vercel AI SDK 7.

## License

MIT
