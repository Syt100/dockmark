# Tasks

- [x] Mount only the active responsive editor layout and keep one form association.
- [x] Block close actions and navigation while saving, and allow save-success closure.
- [x] Protect dirty editors from browser back navigation and unload.
- [x] Disable the `/` search shortcut while a modal is open and mark background content inert.
- [x] Bind import previews to file and mode snapshots and discard stale responses.
- [x] Allow selecting the same import file again and support drag-and-drop selection.
- [x] Add Web regression coverage for editor safety, shortcuts, preview races, and file reselection.
- [x] Remount nested editors when the route switches to another record.
- [x] Replay the original history delta when discarding browser-initiated editor navigation.
- [x] Guard page unload while a save is in flight even without dirty form changes.
- [x] Isolate modal siblings for editors, discard and delete confirmations, and the mobile More menu, restoring previous attributes on close.
- [x] Close delete confirmations on route changes and close the mobile More menu when entering desktop layout.
- [x] Unmount route-dismissed delete confirmations immediately while keeping the normal cancel exit transition.
- [x] Add Web regression coverage for record switching, history replay, saving unload guard, and modal background isolation.
- [x] Run Web type-check, tests, lint, Prettier, and build, then validate this OpenSpec change.
