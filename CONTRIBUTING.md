# Contributing

OpenAGUI stays useful by staying small. Changes should preserve the separation
between the host application, protocol adapters and core runtime.

## Before opening a pull request

```bash
pnpm install
pnpm check
```

Include tests for behavioral changes. New integrations should normally be
separate packages rather than dependencies of `@openagui/core`.
