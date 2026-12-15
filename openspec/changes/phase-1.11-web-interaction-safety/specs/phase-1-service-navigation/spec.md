# phase-1-service-navigation Specification

## ADDED Requirements

### Requirement: Editor navigation safety

Dockmark SHALL protect unsaved editor changes and prevent leaving an editor while its save request is in progress.

#### Scenario: Dirty editor close or navigation requires confirmation

- **WHEN** the user attempts to leave a dirty service, category, or tag editor through cancel, close, Escape, the desktop backdrop, the mobile back action, or a route change including browser back
- **THEN** the UI SHALL keep the editor open and ask the user to confirm discarding the changes
- **AND** choosing to continue editing SHALL keep the current draft and route
- **AND** only choosing to discard SHALL leave the editor.

#### Scenario: Saving blocks interruption

- **WHEN** a save request is in progress
- **THEN** cancel, close, Escape, backdrop dismissal, and route changes SHALL NOT open a discard confirmation or leave the editor
- **AND** a successful save SHALL still finish and navigate to its saved destination with any view query preserved
- **AND** a failed save SHALL keep the editor open with an error and no successful navigation.

#### Scenario: Saving also guards page unload

- **WHEN** the page is about to unload while an editor has unsaved changes or a save request is in progress
- **THEN** Dockmark SHALL request the browser's leave confirmation even if the form has no unsaved changes.

#### Scenario: Discarding browser navigation replays the original intent

- **WHEN** a dirty editor navigation originates from browser back or forward and the user chooses to discard
- **THEN** Dockmark SHALL return to that history target by replaying the original history delta instead of pushing a new history entry
- **AND** the editor SHALL close on the target route.

#### Scenario: Only the active editor layout is mounted

- **WHEN** a service, category, or tag editor is displayed on desktop or mobile
- **THEN** only the active responsive layout SHALL be mounted
- **AND** its form and submit controls SHALL reference one form element and one set of control IDs.

#### Scenario: Editing another record remounts the editor

- **WHEN** the route switches from one service, category, or tag editor record to another record for the same editor component
- **THEN** Dockmark SHALL remount that editor so it loads the target record and does not submit the previous record
- **AND** one editor form route view SHALL be rendered for the active record.

### Requirement: Modal-safe shortcuts and background isolation

Dockmark SHALL keep keyboard focus and shortcuts inside the active modal surface.

#### Scenario: Modal editor isolates background controls

- **WHEN** an editor or confirmation dialog is open
- **THEN** underlying page content SHALL be inert and hidden from assistive technology
- **AND** pressing `/` SHALL NOT focus a search input in the background.

#### Scenario: Search shortcut ignores inert search controls

- **WHEN** the `/` shortcut is pressed and the shortcut owner's search input is inside an inert or `aria-hidden` region
- **THEN** the shortcut SHALL NOT prevent the key event or move focus to that input.

#### Scenario: Confirmation dialog isolates the page beneath it

- **WHEN** an editor, the editor's discard confirmation, a delete confirmation, or the mobile More menu is open
- **THEN** every surface outside its active modal layer SHALL be inert and hidden from assistive technology
- **AND** the active modal layer SHALL remain interactive and focusable
- **AND** closing the modal SHALL restore the prior `inert` and `aria-hidden` attributes.

#### Scenario: Route changes dismiss stale delete confirmations

- **WHEN** a delete confirmation is open and browser back or forward navigation switches to another route
- **THEN** the delete confirmation SHALL close before the destination route is shown
- **AND** the dismissed confirmation SHALL be removed from the DOM immediately instead of running its exit transition
- **AND** the destination editor or page SHALL remain interactive without any modal left in the `inert` state.

#### Scenario: Leaving the mobile layout dismisses the More menu

- **WHEN** the mobile More menu is open and the viewport enters the desktop navigation breakpoint
- **THEN** the More menu SHALL close
- **AND** the page SHALL no longer be inert or have its scroll locked by the dismissed menu.

### Requirement: Service address copy feedback

Dockmark SHALL let users copy a service primary address and confirm the result.

#### Scenario: Copy primary address from card or list view

- **WHEN** the user activates the copy action for a service's primary endpoint
- **THEN** Dockmark SHALL copy that endpoint URL without copying credential hints
- **AND** it SHALL show a transient accessible success notification
- **AND** if copying fails, it SHALL show an accessible failure notification instead of claiming success.
