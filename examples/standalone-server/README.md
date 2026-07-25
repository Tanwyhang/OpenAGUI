# Standalone server

This example proves that OpenAGUI does not require Next.js or React. It runs as
a separate Node.js service on port `3001`.

```bash
AI_GATEWAY_API_KEY=... \
OPENAGUI_APPROVAL_SECRET=replace-me \
pnpm --filter @openagui/example-standalone-server dev
```

Connect an AG-UI `HttpAgent` to `http://localhost:3001/agent`. The example
headers stand in for real authentication:

```ts
new HttpAgent({
  url: "http://localhost:3001/agent",
  headers: {
    "x-user-id": "user-1",
    "x-tenant-id": "tenant-1",
  },
});
```
