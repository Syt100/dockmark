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

#### Scenario: Only the active editor layout is mounted

- **WHEN** a service, category, or tag editor is displayed on desktop or mobile
- **THEN** only the active responsive layout SHALL be mounted
- **AND** its form and submit controls SHALL reference one form element and one set of control IDs.

### Requirement: Modal-safe shortcuts and background isolation

Dockmark SHALL keep keyboard focus and shortcuts inside the active modal surface.

#### Scenario: Modal editor isolates background controls

- **WHEN** an editor or confirmation dialog is open
- **THEN** underlying page content SHALL be inert and hidden from assistive technology
- **AND** pressing `/` SHALL NOT focus a search input in the background.

#### Scenario: Search shortcut ignores inert search controls

- **WHEN** the `/` shortcut is pressed and the shortcut owner's search input is inside an inert or `aria-hidden` region
- **THEN** the shortcut SHALL NOT prevent the key event or move focus to that input.

### Requirement: Service address copy feedback

Dockmark SHALL let users copy a service primary address and confirm the result.

#### Scenario: Copy primary address from card or list view

- **WHEN** the user activates the copy action for a service's primary endpoint
- **THEN** Dockmark SHALL copy that endpoint URL without copying credential hints
- **AND** it SHALL show a transient accessible success notification
- **AND** if copying fails, it SHALL show an accessible failure notification instead of claiming success.
