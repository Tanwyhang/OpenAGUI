# Tool harness

OpenAGUI delegates the tool loop, schema validation, streaming and approvals to
Vercel AI SDK 7. Its harness adds the host-application policy that the generic
model loop does not know.

## Default guarantees

Unless disabled with `harnessInstructions: false`, every agent is instructed
to:

- invoke tools natively instead of printing schemas or proposed JSON;
- use read tools for application facts instead of inventing state;
- claim an operation succeeded only after a matching current-run tool result;
- avoid retrying a denied action unless the user asks again.

Application instructions are appended separately and page context is wrapped
as untrusted data.

## Route tools instead of sending everything

Large tool registries reduce tool-selection reliability and waste model input.
Use `routeTools` to expose only the relevant subset on each AI SDK step:

```ts
const agent = createAgent({
  model: "openai/gpt-5.5",
  instructions: "You are an operations assistant.",
  tools,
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

OpenAGUI validates routed and forced tool names before passing the selection to
AI SDK 7 `prepareStep`. Product-specific routing remains in the host.

## Reliable client runs

The React adapter serializes AG-UI runs, prevents a new user message while
interrupts are unresolved, and can resolve several approvals in one resume:

```ts
await resolveInterrupts(
  interrupts.map((interrupt) => ({
    interrupt,
    approved: decisions[interrupt.id],
  })),
);
```

These rules prevent missing-tool-result histories and duplicate approval
execution while preserving the standard AG-UI interrupt protocol.

The server handler also bounds model history to the latest 50 AG-UI messages
by default. Set `maxMessages` on `createOpenAGUIHandler` when an application
needs a different budget.
