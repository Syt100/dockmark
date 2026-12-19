import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  applyThemeToDocument,
  initializeTheme,
  isThemePreference,
  readStoredThemePreference,
  resetThemeStateForTests,
  resolvedTheme,
  setThemePreference,
  systemPrefersDark,
  themeLabels,
  themePreference,
  themePreferenceOptions,
  themeStorageKey,
} from './index'
import { stubMatchMedia } from './__tests__/matchMediaStub'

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
    vi.unstubAllGlobals()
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

  it('validates theme preferences against the shared option list', () => {
    expect(themePreferenceOptions).toEqual(['system', 'light', 'dark'])
    for (const option of themePreferenceOptions) {
      expect(isThemePreference(option)).toBe(true)
    }
    expect(isThemePreference('sepia')).toBe(false)
    expect(isThemePreference(null)).toBe(false)
    expect(isThemePreference(undefined)).toBe(false)
    expect(isThemePreference(1)).toBe(false)
    expect(isThemePreference({})).toBe(false)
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

  it('does not touch the document class for system changes in fixed mode and applies the latest value on returning to system', () => {
    const media = stubMatchMedia(false)
    const stop = initializeTheme()
    setThemePreference('light')

    const toggle = vi.spyOn(document.documentElement.classList, 'toggle')
    media.setMatches(true)
    expect(systemPrefersDark.value).toBe(true)
    expect(toggle).not.toHaveBeenCalled()

    media.setMatches(false)
    media.setMatches(true)
    expect(systemPrefersDark.value).toBe(true)
    expect(toggle).not.toHaveBeenCalled()
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    setThemePreference('system')
    expect(toggle).toHaveBeenCalledTimes(1)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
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

    expect(media.addListener).toHaveBeenCalledTimes(1)

    media.setMatches(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    stop()
    expect(media.removeListener).toHaveBeenCalledTimes(1)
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
