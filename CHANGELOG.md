# Changelog

## 0.2.0

- Added opt-in visible-page context capture with private-region exclusions,
  server-side validation, size limits and prompt-injection boundaries.
- Added a default tool-use harness that keeps schemas private, grounds claims
  in current-run tool results and prevents automatic retries after denial.
- Added per-step tool routing over AI SDK 7 `prepareStep` and `activeTools`.
- Serialized client runs, blocked new messages while approvals are pending and
  added batched interrupt resolution for reliable multi-tool approvals.
- Bounded server-side conversation history while preserving recent AG-UI tool
  calls and results.
- Exposed current tool calls and explicit running/approving status from the
  headless React hook.

## 0.1.0

- Initial standalone OpenAGUI runtime, AG-UI bridge, signed approvals and thin
  server, Next.js and React adapters.
