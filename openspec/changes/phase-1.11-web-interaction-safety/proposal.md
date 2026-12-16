# Proposal

## Why

The redesigned web app added unsaved-change confirmation, service address copy feedback, a `/` search shortcut, drag-and-drop import, and multi-step import previews. These interactions need explicit safety requirements so they remain consistent and regression-tested: editors can otherwise leave forms mounted twice or be closed while saving, shortcuts can bypass modal focus, and import previews can become stale relative to the selected file or mode.

## What Changes

- Make unsaved-change protection cover editor close actions, Escape, backdrop dismissal, cancel, successful-save navigation, and browser back navigation.
- Block editor cancellation and navigation while a save is in progress, and mount only the active responsive editor layout.
- Replay the original history delta when discarding a browser-initiated editor navigation, remount nested editors when the route targets another record, and warn on page unload while saving.
- Treat open editors and confirmation dialogs as the only interactive surface: background content is inert and the `/` search shortcut does not move focus into it.
- Isolate content outside each active modal layer for editors, discard and delete confirmations, and the mobile More menu, restoring previous attributes on close.
- Keep copy-address actions in service card and list views accompanied by accessible success or failure feedback.
- Bind import previews to the exact selected file version and import mode, discard stale preview responses, and submit the previewed snapshot.
- Support both file-picker and drag-and-drop import, allow selecting the same file again, and invalidate previews when the file or mode changes.
- Increase regression coverage for these flows in the web test suite.

## Non-Goals

- Changing authentication, Worker API contracts, shared data models, or D1/KV ownership.
- Adding new import modes, backup storage, or automatic backups.
- Changing category/tag semantics or adding new navigation destinations.
