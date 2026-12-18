# Tasks

- [x] Add shared slug helpers for normalization (with Chinese/symbol fallback), unique suffix allocation, and create/update resolution.
- [x] Add the shared `slug_conflict` API error code.
- [x] Use the shared resolver in Worker category and tag creation, including automatic collision suffixes and a bounded retry on slug unique races.
- [x] Use the shared resolver in Worker category and tag updates so omitted slugs stay stable and explicit conflicts return `409 slug_conflict`.
- [x] Surface the explicit slug conflict message in Web error localization.
- [x] Add shared regression tests in an independent test file.
- [x] Add Worker API regression tests in an independent test file.
- [x] Run targeted shared, Worker, and Web tests and validate this OpenSpec change when tooling is available.

Note: targeted shared, Worker unit, and Web tests pass. The Miniflare runtime integration suite could not start in this environment because workerd failed to create its local state directory (`CreateDirectory: #5 拒绝访问`).
