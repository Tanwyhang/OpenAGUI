# Next.js adapter

The Next.js integration is intentionally two small files. Agent execution
remains server-side and can be moved to a separate service without changing
the frontend protocol.

```bash
pnpm add @openagui/core @openagui/next zod ai
```

Copy `lib/agent.ts` and `app/api/agent/route.ts`, then replace the example
authentication and tools with application-owned functions.

In a Client Component, opt into fresh visible-page context:

```tsx
const agent = useOpenAGUI({
  endpoint: "/api/agent",
  pageContext: true,
});
```

The hook captures the page at run time. It does not move model execution or
tool credentials into the frontend.
