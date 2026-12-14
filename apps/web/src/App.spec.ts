import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it } from 'vitest'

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
})
