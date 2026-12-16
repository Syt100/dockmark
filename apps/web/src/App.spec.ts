import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App.vue'
import { currentUser } from './auth/state'

const RoutePage = defineComponent({
  name: 'RoutePage',
  setup() {
    return () => h('section', { 'data-testid': 'route-page' }, 'Route page')
  },
})

describe('App route rendering', () => {
  afterEach(() => {
    currentUser.value = null
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('renders top-level route content directly without a transition viewport', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: RoutePage }],
    })
    await router.push('/services')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [router],
        stubs: {
          RouterLink: { template: '<a><slot /></a>' },
          AppButton: true,
          ThemeToggle: true,
        },
      },
    })

    const routePage = wrapper.get('[data-testid="route-page"]')
    const pageShell = routePage.element.parentElement

    expect(pageShell?.className).toContain('px-[var(--dm-page-x)]')
    expect(wrapper.find('.dm-route-viewport').exists()).toBe(false)
    expect(wrapper.find('.dm-route-stage').exists()).toBe(false)
  })

  it('closes the mobile more menu and releases isolation when the viewport enters desktop layout', async () => {
    let matches = false
    const listeners = new Set<(event: MediaQueryListEvent) => void>()
    const mediaQuery = {
      get matches() {
        return matches
      },
      media: '(min-width: 64rem)',
      onchange: null,
      addEventListener: (_event: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') {
          listeners.add(listener as unknown as (event: MediaQueryListEvent) => void)
        }
      },
      removeEventListener: (_event: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') {
          listeners.delete(listener as unknown as (event: MediaQueryListEvent) => void)
        }
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    }
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => mediaQuery),
    )
    currentUser.value = { id: 'usr_1', email: 'admin@example.com', name: 'Admin', mode: 'builtin' }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: RoutePage }],
    })
    await router.push('/services')
    await router.isReady()

    const wrapper = mount(App, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: {
          RouterLink: { template: '<a><slot /></a>' },
          AppButton: true,
          ThemeToggle: true,
        },
      },
    })

    const aside = wrapper.get('aside')
    await wrapper.get('button[aria-controls="mobile-more-menu"]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('#mobile-more-menu').exists()).toBe(true)
      expect(aside.attributes('inert')).toBeDefined()
    })

    matches = true
    for (const listener of listeners) {
      listener({ matches: true } as MediaQueryListEvent)
    }

    await vi.waitFor(() => {
      expect(wrapper.find('#mobile-more-menu').exists()).toBe(false)
      expect(aside.attributes('inert')).toBeUndefined()
      expect(aside.attributes('aria-hidden')).toBeUndefined()
    })
    wrapper.unmount()
  })
})
