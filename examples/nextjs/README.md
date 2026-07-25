# Next.js adapter

The Next.js integration is intentionally two small files. Agent execution
remains server-side and can be moved to a separate service without changing
the frontend protocol.

```bash
pnpm add @openagui/core @openagui/next zod ai
```

Copy `lib/agent.ts` and `app/api/agent/route.ts`, then replace the example
authentication and tools with application-owned functions.
