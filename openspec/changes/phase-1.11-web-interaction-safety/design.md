# Design

## Editor safety

`ResponsiveEditorShell` exposes a `saving` state alongside its existing `dirty` state and renders either the mobile page layout or the desktop dialog layout, never both. Each editor keeps a single form ID so a submit button outside the scrolling body remains associated with the one mounted form.

Closing the editor from its own controls, Escape, the desktop backdrop, or the mobile back button follows the existing dirty confirmation path. The shell also registers a router guard while mounted: when the user is not already closing the editor, navigation away from a dirty editor opens the confirmation and cancels the navigation until the user confirms. While a save is in progress, close controls and navigation are blocked without opening a discard prompt; a successful forced close still navigates to the saved destination.

## Modal isolation

Editors and confirmation dialogs are modal surfaces. Background service views are marked `inert` and `aria-hidden` while their child editor route is active. The global `/` shortcut is ignored while a modal dialog is present, and also when its own search input sits inside an inert or `aria-hidden` background.

## Copy feedback

Primary service addresses provide a copy action in both card and list presentations. Copying uses the Clipboard API with a fallback and reports success or failure through an accessible toast; the copy action never exposes credential hints.

## Import preview integrity

The import view tracks a file version and a preview request token. A preview snapshot records the parsed document, the selected mode, the file version, and the preview response. Only a response whose token, file version, document, and mode still match becomes visible; changing the file or mode clears the visible preview, confirmation text, and in-flight preview state. The import action reads the document and mode from that verified snapshot rather than from mutable UI state.

Import file selection accepts both the hidden file input and a drop zone. Reading a file always clears the native input value so selecting the same file again triggers a new change event. Editing file, mode, and preview controls is disabled while an import request is in progress.
