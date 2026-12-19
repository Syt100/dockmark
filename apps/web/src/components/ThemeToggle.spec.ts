import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetThemeStateForTests, themeLabels, themeStorageKey } from '../theme'
import ThemeToggle from './ThemeToggle.vue'

type ChangeListener = (event: MediaQueryListEvent) => void

function stubColorScheme(matches: boolean) {
  const listeners = new Set<ChangeListener>()
  let currentMatches = matches
  const query = {
    get matches() {
      return currentMatches
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: vi.fn<(event: string, listener: EventListenerOrEventListenerObject) => void>(
      (event, listener) => {
        if (event === 'change' && typeof listener === 'function') {
          listeners.add(listener as ChangeListener)
        }
      },
    ),
    removeEventListener: vi.fn<
      (event: string, listener: EventListenerOrEventListenerObject) => void
    >((event, listener) => {
      if (event === 'change' && typeof listener === 'function') {
        listeners.delete(listener as ChangeListener)
      }
    }),
    addListener: vi.fn<(listener: ChangeListener) => void>(),
    removeListener: vi.fn<(listener: ChangeListener) => void>(),
    dispatchEvent: vi.fn<() => boolean>(() => true),
  } as unknown as MediaQueryList

  window.matchMedia = vi.fn<typeof window.matchMedia>().mockReturnValue(query)

  return {
    query,
    addEventListener: query.addEventListener as ReturnType<typeof vi.fn>,
    removeEventListener: query.removeEventListener as ReturnType<typeof vi.fn>,
    setMatches(nextMatches: boolean) {
      currentMatches = nextMatches
      const event = { matches: nextMatches, media: query.media } as MediaQueryListEvent
      for (const listener of listeners) {
        listener(event)
      }
    },
  }
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    resetThemeStateForTests()
    stubColorScheme(false)
  })

  afterEach(() => {
    resetThemeStateForTests()
    document.documentElement.className = ''
    document.body.innerHTML = ''
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('defaults to following the system theme and offers all three preferences', async () => {
    const media = stubColorScheme(true)
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = wrapper.get('button[aria-haspopup="menu"]')

    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.system)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem(themeStorageKey)).toBeNull()

    await trigger.trigger('click')

    const menu = wrapper.get('[role="menu"]')
    const items = menu.findAll('[role="menuitemradio"]')
    expect(menu.attributes('aria-label')).toBe(themeLabels.menu)
    expect(items.map((item) => item.text())).toEqual(['跟随系统', '浅色', '深色'])
    expect(items.map((item) => item.attributes('aria-checked'))).toEqual(['true', 'false', 'false'])

    media.setMatches(false)
    await wrapper.vm.$nextTick()

    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem(themeStorageKey)).toBeNull()
    wrapper.unmount()
  })

  it('persists an explicit selection and closes the menu', async () => {
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = wrapper.get('button[aria-haspopup="menu"]')

    await trigger.trigger('click')
    const darkOption = wrapper
      .findAll('[role="menuitemradio"]')
      .find((item) => item.text() === '深色')
    await darkOption?.trigger('click')

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.dark)
    expect(trigger.find('[data-theme-icon]').attributes('data-theme-icon')).toBe('moon')

    await trigger.trigger('click')
    const lightOption = wrapper
      .findAll('[role="menuitemradio"]')
      .find((item) => item.text() === '浅色')
    await lightOption?.trigger('click')

    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem(themeStorageKey)).toBe('light')
    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.light)

    await trigger.trigger('click')
    const systemOption = wrapper
      .findAll('[role="menuitemradio"]')
      .find((item) => item.text() === '跟随系统')
    await systemOption?.trigger('click')

    expect(localStorage.getItem(themeStorageKey)).toBe('system')
    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.system)
    expect(trigger.find('[data-theme-icon]').attributes('data-theme-icon')).toBe('monitor')
    wrapper.unmount()
  })

  it('respects a stored dark preference from an earlier version', () => {
    localStorage.setItem(themeStorageKey, 'dark')

    const wrapper = mount(ThemeToggle)

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(wrapper.get('button[aria-haspopup="menu"]').attributes('aria-label')).toBe(
      themeLabels.trigger.dark,
    )
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
    wrapper.unmount()
  })

  it('closes the menu on Escape and outside pointer presses', async () => {
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = wrapper.get('button[aria-haspopup="menu"]')

    await trigger.trigger('click')
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)

    await trigger.trigger('click')
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps multiple header entry points synchronized', async () => {
    const media = stubColorScheme(false)
    const desktop = mount(ThemeToggle, { attachTo: document.body })
    const mobile = mount(ThemeToggle, { attachTo: document.body })

    expect(media.addEventListener).toHaveBeenCalledTimes(1)

    await desktop.get('button[aria-haspopup="menu"]').trigger('click')
    await desktop.findAll('[role="menuitemradio"]')[2]?.trigger('click')

    expect(mobile.get('button[aria-haspopup="menu"]').attributes('aria-label')).toBe(
      themeLabels.trigger.dark,
    )
    expect(mobile.find('[data-theme-icon]').attributes('data-theme-icon')).toBe('moon')

    desktop.unmount()
    media.setMatches(true)
    await mobile.vm.$nextTick()

    expect(mobile.get('button[aria-haspopup="menu"]').attributes('aria-label')).toBe(
      themeLabels.trigger.dark,
    )
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    mobile.unmount()
    expect(media.removeEventListener).toHaveBeenCalledTimes(1)
  })
})
