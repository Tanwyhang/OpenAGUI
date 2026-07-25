# Design principles

1. **The agent runs beside the product.** The frontend is a protocol client,
   not an execution environment.
2. **Core before UI.** A branded floating widget is an example, not the
   architecture.
3. **Protocol before framework.** AG-UI is the public boundary; Next.js is one
   adapter.
4. **Host-owned capabilities.** Applications inject tools and services rather
   than exposing their database to the SDK.
5. **Authorization at execution time.** Tool visibility is useful, but every
   execution is authorized again.
6. **Risk is explicit.** Tools declare `read`, `write`, or `external`.
7. **Optional means removable.** A client, adapter or storage implementation
   must not pull unrelated packages into the core.
8. **Lean public surface.** Do not export internal helpers without a concrete
   integration use case.

## Non-goals for the core repository

- Hosting application business logic.
- Owning user or tenant records.
- Replacing application authorization.
- Requiring a particular database.
- Shipping a product dashboard.
- Maintaining a marketplace catalog.
- Styling the host application.
