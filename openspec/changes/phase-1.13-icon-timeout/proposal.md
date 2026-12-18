# Proposal

## Why

Worker-side service icon discovery currently applies a separate 5 second timeout to each upstream fetch. A slow site can therefore chain page redirects, manifest parsing and candidate downloads into a long-running request, and response body reads are not bounded by the overall operation. Candidate downloads are also evaluated strictly one after another, so a slow high-priority candidate delays every fallback.

On the editor side, icon retrieval cannot be cancelled by the user, is not aborted when the editor closes or saves, and a late response from a superseded request can still replace the preview.

## What Changes

- Bound a complete Worker icon discovery attempt, including redirects, manifests, candidate downloads and response body reads, by one explicit overall deadline of about 12 seconds, while keeping the per-request timeout shorter than the overall deadline.
- Evaluate ranked icon candidates with a small explicit concurrency limit while preserving deterministic candidate priority: the highest-ranked successful candidate is always selected, and lower-priority in-flight requests are cancelled once a winner is chosen.
- Keep every existing SSRF validation, manual redirect check, credential stripping, size limit, candidate limit and failure-classification rule at each hop and each concurrent request.
- Make Web browser-side and server-side icon retrieval cancellable, abort in-flight requests when cancelled, superseded, unmounted or when the source/manual icon changes, and discard stale results.
- Keep saving the service form unblocked while icon discovery is in flight; leaving after a successful save aborts pending discovery.
- Add Worker, shared-contract and Web regression tests for deadlines, body reads, redirects, bounded priority-preserving concurrency, cancellation and stale results.

## Non-Goals

- Changing authentication, D1 schema, slug handling, KV cache ownership, or import/export formats.
- Changing browser discovery's CORS/mixed-content/extension boundaries or adding automatic mode fallback.
- Changing managed R2 storage keys, upload validation, or SVG rasterization.
- Adding background icon scanning, retries, or a public icon proxy.
