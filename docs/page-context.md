# Page context

OpenAGUI can capture the visible text of the current browser viewport and pass
it to the separately running agent service with each AG-UI run.

Page context is opt-in:

```tsx
const agent = useOpenAGUI({
  endpoint: "/api/agent",
  pageContext: true,
});
```

Capture happens immediately before every run, including an approval resume, so
the runtime does not depend on stale page state. The capture excludes form
controls, hidden content, the agent UI itself and any element inside a private
region:

```tsx
<main>
  <section>Visible operational context</section>
  <section data-openagui-private>Sensitive customer notes</section>
  <aside data-openagui-root>{/* agent interface */}</aside>
</main>
```

Pass options when an application needs a smaller budget or additional private
selectors:

```tsx
useOpenAGUI({
  endpoint: "/api/agent",
  pageContext: {
    maxChars: 6_000,
    excludedSelectors: ["[data-financial-data]"],
  },
});
```

The framework-agnostic server handler validates and clamps the forwarded value
before it reaches the model. It labels the content as untrusted reference data
and explicitly prevents page text from changing authorization or becoming
instructions.

The page context is model context, not security context. Authentication,
tenant selection and tool authorization must still come from the server.
