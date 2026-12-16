import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ResponsiveEditorShell from './ResponsiveEditorShell.vue'

function createTestRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/services', component: { template: '<div>services</div>' } },
      {
        path: '/services/new',
        component: ResponsiveEditorShell,
        props: { title: '新建服务', backTo: '/services' },
      },
    ],
  })

  router.push('/services/new')
  return router
}

describe('ResponsiveEditorShell', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    window.matchMedia = vi.fn<typeof window.matchMedia>().mockReturnValue({
      matches: true,
      media: '(min-width: 768px)',
      addEventListener: vi.fn<MediaQueryList['addEventListener']>(),
      removeEventListener: vi.fn<MediaQueryList['removeEventListener']>(),
    } as unknown as MediaQueryList)
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    document.body.style.overflow = ''
    window.history.replaceState(null, '')
  })

  it('closes the desktop dialog through its leave state before returning to the parent route', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      props: {
        title: '新建服务',
        backTo: '/services',
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<button>保存</button>',
      },
    })

    expect(document.body.style.overflow).toBe('hidden')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)

    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(router.currentRoute.value.path).toBe('/services')
  })

  it('keeps the animated dialog separate from the full-screen centering layer', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      props: {
        title: '新建服务',
        backTo: '/services',
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<button>保存</button>',
      },
    })

    const centeringLayer = wrapper.get('.pointer-events-none')
    const dialog = wrapper.get('[role="dialog"]')

    expect(centeringLayer.element.contains(dialog.element)).toBe(true)
    expect(centeringLayer.classes()).toContain('fixed')
    expect(dialog.classes()).toContain('pointer-events-auto')
  })

  it('renders the actions slot in a dedicated footer outside the scrolling dialog body', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      props: {
        title: '编辑服务',
        backTo: '/services',
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<button>表单内容</button>',
        actions: '<button>底部保存</button>',
      },
    })

    const dialog = wrapper.get('[role="dialog"]')
    const scroller = dialog.get('.overflow-y-auto')

    expect(scroller.text()).toContain('表单内容')
    expect(scroller.text()).not.toContain('底部保存')
    expect(dialog.text()).toContain('底部保存')
  })

  it('keeps Tab focus inside the desktop dialog', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      attachTo: document.body,
      props: {
        title: '编辑服务',
        backTo: '/services',
      },
      global: {
        plugins: [router],
      },
      slots: {
        default:
          '<button id="slot-first">表单内容</button><button id="slot-last">最后一项</button>',
      },
    })

    const dialog = wrapper.get('[role="dialog"]')
    const buttons = dialog.findAll('button')
    const first = buttons[0]!
    const last = buttons[buttons.length - 1]!

    last.element.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(document.activeElement).toBe(first.element)

    first.element.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }))
    expect(document.activeElement).toBe(last.element)

    wrapper.unmount()
  })

  it('asks before discarding unsaved changes and restores the editor on cancel', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      attachTo: document.body,
      props: {
        title: '编辑服务',
        backTo: '/services',
        dirty: true,
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<input name="service-name" value="changed" />',
      },
    })

    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()

    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    expect(router.currentRoute.value.path).toBe('/services/new')
    expect(document.activeElement?.hasAttribute('data-confirm-cancel')).toBe(true)

    await wrapper.get('[data-confirm-cancel]').trigger('click')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    await wrapper
      .get('[role="alertdialog"]')
      .findAll('button')
      .find((button) => button.text().includes('放弃并离开'))!
      .trigger('click')

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)

    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(router.currentRoute.value.path).toBe('/services')

    wrapper.unmount()
  })

  it('mounts only the active editor layout and renders the form once', async () => {
    window.matchMedia = vi.fn<typeof window.matchMedia>().mockReturnValue({
      matches: false,
      media: '(min-width: 768px)',
      addEventListener: vi.fn<MediaQueryList['addEventListener']>(),
      removeEventListener: vi.fn<MediaQueryList['removeEventListener']>(),
    } as unknown as MediaQueryList)
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      attachTo: document.body,
      props: {
        title: '编辑服务',
        backTo: '/services',
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<form id="only-form"><button type="button">保存</button></form>',
        actions: '<button type="button">底部保存</button>',
      },
    })

    expect(wrapper.findAll('form')).toHaveLength(1)
    expect(wrapper.find('#only-form').exists()).toBe(true)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('返回')
    wrapper.unmount()
  })

  it('blocks closing and route changes while saving', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      attachTo: document.body,
      props: {
        title: '编辑服务',
        backTo: '/services',
        dirty: true,
        saving: true,
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<input value="changed" />',
      },
    })

    await nextTick()
    expect(wrapper.get('button[aria-label="关闭"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="关闭编辑器"]').attributes('disabled')).toBeDefined()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)

    await router.push('/services')
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/services/new')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('asks before a route change leaves a dirty editor', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      attachTo: document.body,
      props: {
        title: '编辑服务',
        backTo: '/services',
        dirty: true,
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<input value="changed" />',
      },
    })

    await router.push('/services')
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/services/new')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)

    await wrapper.get('[data-confirm-cancel]').trigger('click')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)

    await router.push('/services')
    await nextTick()
    const discard = wrapper
      .get('[role="alertdialog"]')
      .findAll('button')
      .find((button) => button.text().includes('放弃并离开'))
    await discard!.trigger('click')
    await new Promise((resolve) => window.setTimeout(resolve, 300))

    expect(router.currentRoute.value.path).toBe('/services')
    wrapper.unmount()
  })

  it('protects a save in flight from page unload even when the form has no unsaved changes', async () => {
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      props: {
        title: '编辑服务',
        backTo: '/services',
        saving: true,
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<input value="saved value" />',
      },
    })

    await nextTick()
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('replays the original history delta instead of pushing a new entry when discarding changes', async () => {
    window.history.replaceState({ position: 2 }, '')
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/services', component: { template: '<div>services</div>' } },
        {
          path: '/services/new',
          component: ResponsiveEditorShell,
          props: { title: '编辑服务', backTo: '/services' },
        },
      ],
    })
    await router.push('/services')
    await router.push('/services/new')
    await router.isReady()

    const wrapper = mount(ResponsiveEditorShell, {
      attachTo: document.body,
      props: {
        title: '编辑服务',
        backTo: '/services',
        dirty: true,
      },
      global: {
        plugins: [router],
      },
      slots: {
        default: '<input value="changed" />',
      },
    })
    await nextTick()

    window.history.replaceState({ position: 1 }, '')
    await router.push('/services')
    await nextTick()

    const discard = wrapper
      .get('[role="alertdialog"]')
      .findAll('button')
      .find((button) => button.text().includes('放弃并离开'))!
    const pushSpy = vi.spyOn(router, 'push')
    const goSpy = vi.spyOn(router, 'go')

    await discard.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/services'), {
      timeout: 2000,
    })

    expect(goSpy).toHaveBeenCalledWith(-1)
    expect(pushSpy).not.toHaveBeenCalled()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)

    pushSpy.mockRestore()
    goSpy.mockRestore()
    wrapper.unmount()
  })
})
