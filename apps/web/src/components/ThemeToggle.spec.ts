import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetThemeStateForTests, themeLabels, themeStorageKey } from '../theme'
import { stubMatchMedia } from '../theme/__tests__/matchMediaStub'
import ThemeToggle from './ThemeToggle.vue'

function getTrigger(wrapper: VueWrapper) {
  return wrapper.get<HTMLButtonElement>('button[aria-haspopup="menu"]')
}

function getItems(wrapper: VueWrapper) {
  return wrapper.findAll<HTMLButtonElement>('[role="menuitemradio"]')
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    resetThemeStateForTests()
    stubMatchMedia(false)
  })

  afterEach(() => {
    resetThemeStateForTests()
    document.documentElement.className = ''
    document.body.innerHTML = ''
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('defaults to following the system theme and offers all three preferences', async () => {
    const media = stubMatchMedia(true)
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.system)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem(themeStorageKey)).toBeNull()

    await trigger.trigger('click')

    const menu = wrapper.get('[role="menu"]')
    const items = getItems(wrapper)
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
    const trigger = getTrigger(wrapper)

    await trigger.trigger('click')
    const darkOption = getItems(wrapper).find((item) => item.text() === '深色')
    await darkOption?.trigger('click')

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.dark)
    expect(trigger.find('[data-theme-icon]').attributes('data-theme-icon')).toBe('moon')

    await trigger.trigger('click')
    const lightOption = getItems(wrapper).find((item) => item.text() === '浅色')
    await lightOption?.trigger('click')

    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem(themeStorageKey)).toBe('light')
    expect(trigger.attributes('aria-label')).toBe(themeLabels.trigger.light)

    await trigger.trigger('click')
    const systemOption = getItems(wrapper).find((item) => item.text() === '跟随系统')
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

  it('focuses the active option when the menu opens by keyboard or click', async () => {
    localStorage.setItem(themeStorageKey, 'light')
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    trigger.element.focus()
    await trigger.trigger('click')
    await wrapper.vm.$nextTick()

    const items = getItems(wrapper)
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(items.map((item) => item.attributes('tabindex'))).toEqual(['-1', '-1', '-1'])
    expect(document.activeElement).toBe(items[1]?.element)
    wrapper.unmount()
  })

  it('moves focus with ArrowUp, ArrowDown, Home, and End and wraps around', async () => {
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    await trigger.trigger('click')
    await wrapper.vm.$nextTick()

    const items = getItems(wrapper)
    const [systemItem, lightItem, darkItem] = items.map((item) => item.element)
    expect(document.activeElement).toBe(systemItem)

    await items[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(lightItem)

    await items[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(darkItem)

    await items[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(systemItem)

    await items[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(darkItem)

    await items[0]!.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(systemItem)

    await items[0]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(darkItem)

    await items[0]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(lightItem)

    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('closes on Escape and restores focus to the trigger', async () => {
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    trigger.element.focus()
    await trigger.trigger('click')
    await wrapper.vm.$nextTick()
    expect(document.activeElement).not.toBe(trigger.element)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
    wrapper.unmount()
  })

  it('restores focus to the trigger after selecting an option by mouse', async () => {
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    await trigger.trigger('click')
    await wrapper.vm.$nextTick()
    const darkItem = getItems(wrapper)[2]!
    await darkItem.trigger('click')

    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
    wrapper.unmount()
  })

  it('closes on Tab and Shift+Tab without stealing focus', async () => {
    const outsideButton = document.createElement('button')
    outsideButton.type = 'button'
    outsideButton.textContent = 'outside'
    document.body.append(outsideButton)

    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    await trigger.trigger('click')
    await wrapper.vm.$nextTick()
    expect(document.activeElement).toBe(getItems(wrapper)[0]?.element)

    outsideButton.focus()
    const items = getItems(wrapper)
    await items[0]!.trigger('keydown', { key: 'Tab' })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(outsideButton)

    await trigger.trigger('click')
    await wrapper.vm.$nextTick()
    outsideButton.focus()
    await getItems(wrapper)[0]!.trigger('keydown', { key: 'Tab', shiftKey: true })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(outsideButton)
    wrapper.unmount()
  })

  it('closes on outside pointer presses without stealing focus', async () => {
    const outsideButton = document.createElement('button')
    outsideButton.type = 'button'
    document.body.append(outsideButton)

    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    await trigger.trigger('click')
    await wrapper.vm.$nextTick()
    outsideButton.focus()

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(outsideButton)
    wrapper.unmount()
  })

  it('keeps the menu open on pointer presses inside the trigger or menu', async () => {
    const wrapper = mount(ThemeToggle, { attachTo: document.body })
    const trigger = getTrigger(wrapper)

    await trigger.trigger('click')
    await wrapper.vm.$nextTick()

    trigger.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)

    getItems(wrapper)[1]?.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('keeps multiple header entry points synchronized', async () => {
    const media = stubMatchMedia(false)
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
