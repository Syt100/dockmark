import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  applyThemeToDocument,
  darkSchemeQuery,
  initializeTheme,
  readStoredThemePreference,
  resetThemeStateForTests,
  resolvedTheme,
  setThemePreference,
  systemPrefersDark,
  themeLabels,
  themePreference,
  themeStorageKey,
} from './index'

type ChangeListener = (event: MediaQueryListEvent) => void

interface MediaStub {
  query: MediaQueryList
  setMatches: (matches: boolean) => void
  changeListeners: Set<ChangeListener>
  addEventListener: ReturnType<typeof vi.fn>
  removeEventListener: ReturnType<typeof vi.fn>
}

function stubMatchMedia(matches: boolean, options: { legacyOnly?: boolean } = {}): MediaStub {
  let currentMatches = matches
  const changeListeners = new Set<ChangeListener>()
  const legacyListeners = new Set<ChangeListener>()

  const addEventListener = vi.fn<
    (event: string, listener: EventListenerOrEventListenerObject) => void
  >((event, listener) => {
    if (event === 'change' && typeof listener === 'function') {
      changeListeners.add(listener as ChangeListener)
    }
  })
  const removeEventListener = vi.fn<
    (event: string, listener: EventListenerOrEventListenerObject) => void
  >((event, listener) => {
    if (event === 'change' && typeof listener === 'function') {
      changeListeners.delete(listener as ChangeListener)
    }
  })
  const query = {
    get matches() {
      return currentMatches
    },
    media: darkSchemeQuery,
    onchange: null,
    addEventListener: options.legacyOnly ? undefined : addEventListener,
    removeEventListener: options.legacyOnly ? undefined : removeEventListener,
    addListener: vi.fn<(listener: ChangeListener) => void>((listener) => {
      legacyListeners.add(listener)
    }),
    removeListener: vi.fn<(listener: ChangeListener) => void>((listener) => {
      legacyListeners.delete(listener)
    }),
    dispatchEvent: vi.fn<() => boolean>(() => true),
  } as unknown as MediaQueryList

  window.matchMedia = vi.fn<typeof window.matchMedia>().mockReturnValue(query)

  return {
    query,
    changeListeners,
    addEventListener,
    removeEventListener,
    setMatches(nextMatches: boolean) {
      currentMatches = nextMatches
      const event = { matches: nextMatches, media: darkSchemeQuery } as MediaQueryListEvent
      for (const listener of changeListeners) {
        listener(event)
      }
      for (const listener of legacyListeners) {
        listener(event)
      }
    },
  }
}

describe('theme module', () => {
  beforeEach(() => {
    resetThemeStateForTests()
    document.documentElement.className = ''
    localStorage.clear()
  })

  afterEach(() => {
    resetThemeStateForTests()
    document.documentElement.className = ''
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('follows the system light preference by default without persisting a choice', () => {
    stubMatchMedia(false)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    const stop = initializeTheme()

    expect(themePreference.value).toBe('system')
    expect(resolvedTheme.value).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(setItem).not.toHaveBeenCalled()
    expect(localStorage.getItem(themeStorageKey)).toBeNull()
    stop()
  })

  it('follows the system dark preference by default without persisting a choice', () => {
    stubMatchMedia(true)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    const stop = initializeTheme()

    expect(themePreference.value).toBe('system')
    expect(resolvedTheme.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(setItem).not.toHaveBeenCalled()
    stop()
  })

  it('keeps explicit light and dark preferences stored by earlier versions', () => {
    const media = stubMatchMedia(true)
    localStorage.setItem(themeStorageKey, 'light')

    const stopLight = initializeTheme()
    expect(themePreference.value).toBe('light')
    expect(resolvedTheme.value).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    media.setMatches(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    stopLight()

    resetThemeStateForTests()
    document.documentElement.className = ''
    stubMatchMedia(false)
    localStorage.setItem(themeStorageKey, 'dark')

    const stopDark = initializeTheme()
    expect(themePreference.value).toBe('dark')
    expect(resolvedTheme.value).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    stopDark()
  })

  it('falls back to system for missing or invalid stored values', () => {
    localStorage.setItem(themeStorageKey, 'sepia')
    expect(readStoredThemePreference()).toBe('system')

    localStorage.removeItem(themeStorageKey)
    expect(readStoredThemePreference()).toBe('system')
  })

  it('updates live when the system color scheme changes while following system', () => {
    const media = stubMatchMedia(false)
    const stop = initializeTheme()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    media.setMatches(true)

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(resolvedTheme.value).toBe('dark')

    media.setMatches(false)

    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(resolvedTheme.value).toBe('light')
    expect(setItem).not.toHaveBeenCalled()
    stop()
  })

  it('ignores system changes with an explicit preference and applies the latest system value when returning to system', () => {
    const media = stubMatchMedia(false)
    const stop = initializeTheme()

    setThemePreference('light')
    expect(localStorage.getItem(themeStorageKey)).toBe('light')

    media.setMatches(true)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(systemPrefersDark.value).toBe(true)

    setThemePreference('system')
    expect(localStorage.getItem(themeStorageKey)).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    media.setMatches(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    stop()
  })

  it('persists an explicit dark selection', () => {
    stubMatchMedia(false)
    const stop = initializeTheme()

    setThemePreference('dark')

    expect(themePreference.value).toBe('dark')
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    stop()
  })

  it('still works when localStorage is unavailable', () => {
    stubMatchMedia(true)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    const stop = initializeTheme()
    expect(themePreference.value).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    expect(() => setThemePreference('light')).not.toThrow()
    expect(themePreference.value).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    stop()
  })

  it('supports the legacy matchMedia listener API', () => {
    const media = stubMatchMedia(false, { legacyOnly: true })
    const stop = initializeTheme()

    media.setMatches(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    stop()
    media.setMatches(false)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('shares one system listener across callers and removes it after the last release', () => {
    const media = stubMatchMedia(false)
    const stopFirst = initializeTheme()
    const stopSecond = initializeTheme()

    expect(media.addEventListener).toHaveBeenCalledTimes(1)

    stopFirst()
    expect(media.removeEventListener).not.toHaveBeenCalled()
    media.setMatches(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    stopSecond()
    expect(media.removeEventListener).toHaveBeenCalledTimes(1)
  })

  it('applies the resolved theme directly', () => {
    applyThemeToDocument('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    applyThemeToDocument('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('provides Chinese labels for every preference', () => {
    expect(themeLabels.menu).toBe('主题模式')
    expect(themeLabels.options).toEqual({
      system: '跟随系统',
      light: '浅色',
      dark: '深色',
    })
    expect(themeLabels.trigger).toEqual({
      system: '主题：跟随系统',
      light: '主题：浅色',
      dark: '主题：深色',
    })
  })
})
