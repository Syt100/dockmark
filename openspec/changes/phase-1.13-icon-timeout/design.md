# Design

## Worker overall deadline

`automaticIconLimits` gains an explicit overall deadline (`overallTimeoutMs: 12_000`) and candidate concurrency limit (`iconFetchConcurrency: 2`) alongside the existing per-request `timeoutMs: 5000`.

Each Worker discovery attempt creates one deadline with `AbortController` and a single timer. Every outgoing hop (page, each redirect, manifest, each candidate request) receives a derived signal that aborts when either its own per-request timer (capped by the remaining overall budget) or the overall deadline fires. Response bodies are consumed inside the hop scope so slow bodies, including streamed HTML parsing and bounded image reads, are cancelled when the signal aborts. The deadline also listens to the request's external abort signal so a disconnected/cancelled client stops upstream work.

Expired overall deadlines surface as `IconDiscoveryTimeoutError` and map to the existing HTTP 408 timeout response; per-request expiry skips an individual candidate as before, except for the page request which reports timeout. Trace labels remain fixed literals (`timeout`, status codes, MIME classes) with no URLs or headers.

## Priority-preserving bounded concurrency

Candidates are ranked deterministically before fetching. A small scheduler keeps up to `iconFetchConcurrency` candidate evaluations in flight, started in rank order, but results are consumed in rank order. A lower-ranked candidate that finishes early is not selected while a higher-ranked candidate is still pending; if the higher-ranked one fails, the already-finished lower one can be selected without another request. When a winner is chosen, a search-scoped abort signal cancels remaining in-flight candidates. Storage errors and overall deadline expiry still stop discovery instead of being treated as a skippable candidate failure. Every concurrent fetch still calls `assertSafeExternalUrl` before each hop and follows redirects manually with the same limits.

## Web cancellation and stale results

The API client accepts an optional `AbortSignal` for `fetchServiceIcon` and `uploadServiceIcon`. Browser discovery accepts an optional `AbortSignal`, forwards it to fetches and image probes, and stops instead of falling back to probes when cancelled.

`ServiceIconEditor` owns at most one active discovery request with a sequence token and `AbortController`:

- starting a new discovery aborts any previous one;
- a visible cancel action aborts the active request and resets loading state;
- changing the selected source or manually changing the icon/icon type cancels pending discovery;
- unmounting (including after a successful save closes the editor) aborts pending discovery;
- completions whose token is no longer current or whose signal is aborted never update candidate, error or feedback state.

Saving is not gated on icon discovery: the parent editor's save action remains enabled while discovery runs, and the pending request is aborted when the editor closes or unmounts.
