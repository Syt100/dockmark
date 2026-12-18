# phase-1-service-navigation Specification

## ADDED Requirements

### Requirement: Worker icon discovery has one bounded overall deadline

Dockmark SHALL bound a complete Worker-side icon discovery attempt with one explicit overall deadline of about 12 seconds that covers redirects, metadata requests, candidate downloads and response body reads, while retaining the shorter per-request timeout.

#### Scenario: Overall deadline expires during multi-step discovery

- **WHEN** a Worker discovery attempt accumulates page, redirect, manifest or candidate fetch time up to the overall deadline
- **THEN** the Worker SHALL abort in-flight upstream requests, stop starting new upstream requests, and report a timeout to the client
- **AND** the total attempt SHALL NOT exceed the overall deadline plus the final storage step.

#### Scenario: Redirect chain consumes the deadline

- **WHEN** a target redirects through allowed public locations and the redirect chain or delayed responses exceed the overall deadline
- **THEN** the overall deadline SHALL still stop the attempt even though each individual hop is below the per-request timeout
- **AND** every followed redirect SHALL continue to pass the existing public-target safety validation and redirect count limit.

#### Scenario: Response body stalls

- **WHEN** an upstream response sends headers but its body cannot finish within the request or overall budget
- **THEN** reading the bounded body SHALL be cancelled and classified as a timeout
- **AND** the stalled body SHALL NOT keep the discovery response open beyond the deadline.

### Requirement: Worker candidate fetching is bounded and priority-preserving

Dockmark SHALL evaluate remaining ranked icon candidates with a small explicit concurrency limit while selecting the icon deterministically by candidate priority.

#### Scenario: Higher-priority candidate is slower than a lower-priority candidate

- **WHEN** several ranked candidates are fetched concurrently and a lower-priority candidate succeeds before a higher-priority candidate finishes
- **THEN** the Worker SHALL wait for the higher-priority candidate's outcome and select it if it succeeds
- **AND** the Worker SHALL fall back to the already completed lower-priority candidate if the higher-priority candidate fails or times out without expiring the overall deadline.

#### Scenario: Candidate concurrency stays bounded

- **WHEN** discovery evaluates multiple candidates
- **THEN** no more candidate downloads SHALL be in flight at once than the explicit concurrency limit
- **AND** once a candidate is selected, remaining lower-priority in-flight requests SHALL be aborted.

#### Scenario: Concurrent candidates preserve safety and failure rules

- **WHEN** candidates are fetched concurrently, including candidates that redirect
- **THEN** each hop SHALL apply the existing public HTTP(S) URL validation, manual redirect validation, credential omission, size limits and per-request timeout
- **AND** storage failures and overall deadline expiry SHALL still stop discovery instead of being skipped as candidate failures.

### Requirement: Web icon retrieval is cancellable and ignores stale results

Dockmark SHALL let users cancel automatic icon discovery in the service editor and SHALL ensure cancelled, superseded or unmounted discovery results never update the editor or block saving.

#### Scenario: User cancels icon retrieval

- **WHEN** browser-side or Worker-side icon discovery is in progress
- **THEN** the editor SHALL expose a cancel action that aborts the in-flight request and clears the loading state
- **AND** no error or candidate SHALL be shown from the cancelled request
- **AND** the existing service icon SHALL remain unchanged.

#### Scenario: Stale discovery completes late

- **WHEN** a request is cancelled, superseded by another discovery, invalidated by changing the source or manually changing the icon, or the editor unmounts, and the old request later resolves or fails
- **THEN** its result SHALL be ignored and SHALL NOT replace the candidate, error or feedback of the current state.

#### Scenario: Saving is not blocked by icon discovery

- **WHEN** the user saves the service while icon discovery is still pending
- **THEN** the save action SHALL remain available and SHALL NOT wait for icon discovery
- **AND** closing or unmounting the editor after the save SHALL abort the pending discovery request.
