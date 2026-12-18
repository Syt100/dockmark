# Tasks

- [x] Add explicit overall deadline and candidate concurrency limits to shared automatic icon limits.
- [x] Apply one overall deadline across Worker redirects, manifests, candidate requests and bounded body reads, mapping expiry to the existing timeout response.
- [x] Evaluate Worker icon candidates with bounded concurrency while selecting the highest-priority successful candidate and cancelling losers.
- [x] Preserve SSRF validation, manual redirects, credential omission, size/candidate limits and timeout trace labels for every concurrent hop.
- [x] Pass cancellation signals from the Worker route and Web API client; make browser discovery abortable.
- [x] Make the service icon editor cancellable, abort on cancel/supersede/source change/unmount, ignore stale completions, and keep saving unblocked.
- [x] Add shared, Worker and Web regression tests for overall deadline, body reads, redirects, priority-preserving concurrency and cancellation/stale results.
- [x] Run targeted tests, type checks and lint, then validate this OpenSpec change.

Validation note: shared tests, Worker unit tests (`test/service-icons.test.ts`), Web icon/editor tests, Web lint/type-check and Prettier checks pass, and `openspec validate phase-1.13-icon-timeout --strict` is valid. The Miniflare-backed Worker integration suite could not start in this environment (`CreateDirectory: 拒绝访问; path = miniflare-CacheObject`), so it was not run here.
