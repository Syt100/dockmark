# Design

## Preference model

Theme preference has three values stored under the existing `dockmark-theme` key:

- `system`: follow the browser/OS color scheme (default when the key is missing, invalid, or unreadable).
- `light`: explicit light theme.
- `dark`: explicit dark theme.

Values `light` and `dark` written by earlier versions are still valid explicit preferences and are never migrated away. Entering `system` does not write the key during initialization; it is only persisted when the user explicitly selects it in the theme menu. This avoids turning a default into an explicit choice.

## Runtime module

`apps/web/src/theme/index.ts` owns the shared reactive state (`themePreference`, `prefersDark`, `resolvedTheme`), persistence with `localStorage` failure tolerance, the `matchMedia('(prefers-color-scheme: dark)')` change listener, and the `dark` class toggle on `document.documentElement`. All `ThemeToggle` instances share this module state so every header entry point stays in sync.

## First paint

`apps/web/index.html` contains a tiny inline script in `<head>` that runs before the module bundle and applies the `dark` class using the same resolution rules. The runtime module re-applies the class after hydration as a safety net.

## Control and labels

The header control becomes a menu button (`aria-haspopup="menu"`) opening a `role="menu"` with three `menuitemradio` options: 跟随系统 / 浅色 / 深色. It supports outside-click and Escape dismissal. Labels live in `themePreferenceLabels` and the trigger `aria-label`/`title` reflects the current preference. No i18n framework exists in the project, so labels stay Chinese.
