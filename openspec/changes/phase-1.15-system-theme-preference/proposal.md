## Why

The existing theme toggle only offers light and dark and persists whatever the first resolved theme was, even when the user never made a choice. Users who want the frontend to follow their operating system or browser color scheme have to toggle manually, and the theme class is only applied after the Vue bundle mounts, which causes a light flash on dark-system first paint.

## What Changes

- Add an explicit "follow system" theme preference and make it the default when no preference is stored.
- Keep explicit light and dark choices persisted and authoritative, including values already stored by earlier versions.
- Listen for system color scheme changes while the preference is "follow system" and update the rendered theme live without persisting a new preference.
- Apply the resolved theme before first paint through a small inline bootstrap script in `apps/web/index.html`, sharing the same storage key and resolution rules as the runtime theme module.
- Replace the single light/dark toggle with a theme menu that exposes all three preferences, shows the current preference, and stays synchronized across every header entry point.
- Centralize user-facing Chinese labels for the theme control in one module.
- Add regression tests for default resolution, persistence, system change listening, first paint, legacy stored values, labels, and menu interaction.

## Non-Goals

- No new i18n framework or locale switching; user-facing labels remain Chinese.
- No backend, API, D1, KV, authentication, import/export, or browser extension changes.
- No redesign of the existing light/dark design tokens.
