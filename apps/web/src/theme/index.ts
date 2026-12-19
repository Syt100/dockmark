import { computed, ref, watch } from 'vue'

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const themeStorageKey = 'dockmark-theme'
export const darkSchemeQuery = '(prefers-color-scheme: dark)'

export const themePreferenceOptions: readonly ThemePreference[] = ['system', 'light', 'dark']

export const themeLabels: {
  readonly menu: string
  readonly options: Record<ThemePreference, string>
  readonly trigger: Record<ThemePreference, string>
} = {
  menu: '主题模式',
  options: {
    system: '跟随系统',
    light: '浅色',
    dark: '深色',
  },
  trigger: {
    system: '主题：跟随系统',
    light: '主题：浅色',
    dark: '主题：深色',
  },
}

export const themePreference = ref<ThemePreference>('system')
export const systemPrefersDark = ref(false)
export const resolvedTheme = computed<ResolvedTheme>(() => {
  if (themePreference.value === 'system') {
    return systemPrefersDark.value ? 'dark' : 'light'
  }

  return themePreference.value
})

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

export function readStoredThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(themeStorageKey)
    if (isThemePreference(stored)) {
      return stored
    }
  } catch {
    // Storage can be unavailable (privacy mode, blocked cookies); fall back to system.
  }

  return 'system'
}

function readSystemPrefersDark(): { matches: boolean; query: MediaQueryList | null } {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return { matches: false, query: null }
  }

  try {
    const query = window.matchMedia(darkSchemeQuery)
    return { matches: query.matches, query }
  } catch {
    return { matches: false, query: null }
  }
}

export function applyThemeToDocument(theme: ResolvedTheme = resolvedTheme.value): void {
  if (typeof document === 'undefined') {
    return
  }

  document.documentElement.classList.toggle('dark', theme === 'dark')
}

export function persistThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(themeStorageKey, preference)
  } catch {
    // Keep the in-memory selection when persistence is unavailable.
  }
}

export function setThemePreference(preference: ThemePreference): void {
  themePreference.value = preference
  persistThemePreference(preference)
  applyThemeToDocument()
}

let initialized = false
let stopSystemListener: (() => void) | null = null
let listenerRefs = 0

function attachSystemListener(): () => void {
  const { matches, query } = readSystemPrefersDark()
  systemPrefersDark.value = matches

  if (!query) {
    return () => {}
  }

  const handleSystemChange = (event: MediaQueryListEvent) => {
    systemPrefersDark.value = event.matches
    if (themePreference.value === 'system') {
      applyThemeToDocument()
    }
  }

  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', handleSystemChange)
    return () => {
      query.removeEventListener('change', handleSystemChange)
    }
  }

  // Safari < 14 only exposes the deprecated listener API.
  if (typeof query.addListener === 'function') {
    query.addListener(handleSystemChange)
    return () => {
      query.removeListener(handleSystemChange)
    }
  }

  return () => {}
}

/**
 * Synchronizes theme state with storage and the system color scheme and starts
 * listening for system changes. Concurrent callers share one listener; the
 * returned release function removes the listener once every caller released.
 */
export function initializeTheme(): () => void {
  if (!initialized) {
    initialized = true
    themePreference.value = readStoredThemePreference()
  }

  if (!stopSystemListener) {
    stopSystemListener = attachSystemListener()
  } else {
    systemPrefersDark.value = readSystemPrefersDark().matches
  }

  applyThemeToDocument()
  listenerRefs += 1

  let released = false
  return () => {
    if (released) {
      return
    }

    released = true
    listenerRefs -= 1

    if (listenerRefs <= 0) {
      listenerRefs = 0
      stopSystemListener?.()
      stopSystemListener = null
    }
  }
}

/** Resets module state between tests. */
export function resetThemeStateForTests(): void {
  stopSystemListener?.()
  stopSystemListener = null
  listenerRefs = 0
  initialized = false
  themePreference.value = 'system'
  systemPrefersDark.value = false
}

watch(resolvedTheme, (theme) => {
  applyThemeToDocument(theme)
})
