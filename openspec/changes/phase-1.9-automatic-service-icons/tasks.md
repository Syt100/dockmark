# Tasks

- [x] Check managed references before writes and keep source URLs out of object metadata.
- [x] Bound portable exports, align v2 record limits and restore only assets used by the final import plan.
- [x] Test authenticated asset delivery, request validation, candidate recovery and storage failures.

- [x] Stream bounded HTML metadata and retain early declarations from large documents.
- [x] Offer explicit direct hosting of external candidates and pasted image URLs without automatic mode switching.
- [x] Render bounded static SVG to PNG and verify that unsafe originals cannot enter managed storage.

- [x] Add private R2 icon buckets/bindings for development or preview and production environments.
- [x] Scope all preview R2 operations to one PR, preserving logical keys and production storage.
- [x] Clean up closed PR prefixes and test isolation, retries and error handling.
- [x] Add shared automatic-icon API types, discovery result types, and explicit fetch/upload limits.
- [x] Implement managed icon validation, SHA-256 content addressing, R2 storage, and authenticated asset delivery.
- [x] Implement deterministic HTML, manifest, and conventional-path icon candidate discovery and ranking.
- [x] Implement browser-side discovery with CORS-readable upload and external-URL fallback behavior.
- [x] Implement Worker-side discovery with SSRF validation, manual redirect validation, credential stripping, size limits, candidate limits, and timeouts.
- [x] Add service-editor source-endpoint selection, Browser fetch and Server fetch actions, preview, retry, and failure-preserves-existing-icon behavior.
- [x] Render `iconType=r2` through the authenticated managed-asset route with stable fallbacks.
- [x] Add export schema v2 managed icon assets while retaining import compatibility with schema v1.
- [x] Validate v2 managed assets by hash/media type and restore them into destination R2 before restoring item references.
- [x] Add Web, Worker, shared-contract, SSRF, import/export, and icon-rendering regression coverage.
- [x] Run `corepack pnpm validate` after implementation.
- [x] Run `openspec validate --all --strict --no-interactive` when the OpenSpec CLI is available.

Validation note: `phase-1.9-automatic-service-icons` passes strict OpenSpec validation. The workspace-wide `--all` command was executed and also reports a pre-existing, unrelated `phase-1.7-interaction-fluidity` delta error.
