import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'

import ServiceEditorView from './ServiceEditorView.vue'

function createTestRouter(initialPath = '/services/new') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/services', component: { template: '<div>services</div>' } },
      { path: '/services/new', component: ServiceEditorView },
      { path: '/services/:id/edit', component: ServiceEditorView },
    ],
  })

  router.push(initialPath)
  return router
}

async function mountEditorWithEmptyReferences(initialPath = '/services/new') {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
    const path = String(input)

    if (path === '/api/categories') {
      return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
    }

    if (path === '/api/tags') {
      return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
    }

    return Promise.resolve(new Response('{}', { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  const router = createTestRouter(initialPath)
  await router.isReady()
  const wrapper = mount(ServiceEditorView, {
    global: { plugins: [router] },
  })

  return { router, wrapper }
}

describe('ServiceEditorView', () => {
  it('shows the create form while category and tag references are still loading', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const path = String(input)

      if (path === '/api/categories' || path === '/api/tags') {
        return new Promise<Response>(() => {})
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })

    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ServiceEditorView, {
      global: {
        plugins: [router],
      },
    })

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/categories', {
        headers: {
          'content-type': 'application/json',
        },
      })
    })

    expect(wrapper.text()).toContain('服务名称')
    expect(wrapper.text()).toContain('访问地址')
    expect(wrapper.text()).toContain('标签加载中...')
    expect(wrapper.text()).not.toContain('正在加载服务信息...')

    vi.unstubAllGlobals()
  })

  it('keeps the edit form in a loading state until the service record is loaded', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const path = String(input)

      if (path === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
      }

      if (path === '/api/tags') {
        return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
      }

      if (path === '/api/items/item_1') {
        return new Promise<Response>(() => {})
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })

    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter('/services/item_1/edit')
    await router.isReady()

    const wrapper = mount(ServiceEditorView, {
      global: {
        plugins: [router],
      },
    })

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/items/item_1', {
        headers: {
          'content-type': 'application/json',
        },
      })
    })

    expect(wrapper.text()).toContain('正在加载服务信息...')
    expect(wrapper.find('.dm-editor-loading').exists()).toBe(true)
    expect(wrapper.findAll('.dm-skeleton').length).toBeGreaterThan(8)
    expect(wrapper.text()).not.toContain('访问地址')

    vi.unstubAllGlobals()
  })

  it('shows searchable compact tag selection when many tags exist', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const path = String(input)

      if (path === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
      }

      if (path === '/api/tags') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              tags: Array.from({ length: 9 }, (_, index) => ({
                id: `tag_${index}`,
                name: index === 8 ? '监控' : `标签 ${index}`,
                slug: index === 8 ? 'monitoring' : `tag-${index}`,
                createdAt: '2026-05-29T00:00:00.000Z',
              })),
            }),
            { status: 200 },
          ),
        )
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })

    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ServiceEditorView, {
      global: {
        plugins: [router],
      },
    })

    await flushPromises()

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('已选 0 个')
    })

    const input = wrapper.get('input[aria-label="搜索标签"]')
    await input.setValue('monitor')

    expect(wrapper.text()).toContain('监控')
    expect(wrapper.text()).not.toContain('标签 1')

    vi.unstubAllGlobals()
  })

  it('preserves loaded service icon type and previews the primary favicon', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const path = String(input)

      if (path === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
      }

      if (path === '/api/tags') {
        return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
      }

      if (path === '/api/items/item_1') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              item: {
                id: 'item_1',
                categoryId: null,
                name: 'Grafana',
                description: null,
                icon: null,
                iconType: 'favicon',
                credentialHint: null,
                note: null,
                status: 'active',
                sortOrder: 0,
                createdAt: '2026-05-29T00:00:00.000Z',
                updatedAt: '2026-05-29T00:00:00.000Z',
                tags: [],
                endpoints: [
                  {
                    id: 'end_1',
                    itemId: 'item_1',
                    label: '公网',
                    url: 'https://grafana.example.test/dashboards',
                    kind: 'public',
                    isPrimary: true,
                    sortOrder: 0,
                    createdAt: '2026-05-29T00:00:00.000Z',
                    updatedAt: '2026-05-29T00:00:00.000Z',
                  },
                ],
              },
            }),
            { status: 200 },
          ),
        )
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })

    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter('/services/item_1/edit')
    await router.isReady()

    const wrapper = mount(ServiceEditorView, {
      global: {
        plugins: [router],
      },
    })

    await vi.waitFor(() => {
      expect(wrapper.get('select[name="service-icon-type"]').element).toHaveProperty(
        'value',
        'favicon',
      )
    })

    expect(wrapper.findAll('input').some((input) => input.element.value === 'Grafana')).toBe(true)
    expect(wrapper.get('select[name="service-icon-type"]').element).toHaveProperty(
      'value',
      'favicon',
    )
    expect(wrapper.find('img[alt="Grafana 图标"]').attributes('src')).toBe(
      'https://grafana.example.test/favicon.ico',
    )
    expect(wrapper.text()).not.toContain('保存后将使用主地址的 favicon')

    vi.unstubAllGlobals()
  })

  it('confirms before leaving a create form with unsaved changes', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const path = String(input)

      if (path === '/api/categories' || path === '/api/tags') {
        return new Promise<Response>(() => {})
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(ServiceEditorView, {
      global: {
        plugins: [router],
      },
    })

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled()
    })

    await wrapper.get('input').setValue('新的服务')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()

    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)
    expect(router.currentRoute.value.path).toBe('/services/new')

    await wrapper.get('[data-confirm-cancel]').trigger('click')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)

    const cancel = wrapper.findAll('button').find((button) => button.text() === '取消')
    expect(cancel).toBeDefined()
    await cancel!.trigger('click')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)

    const discard = wrapper
      .find('[role="alertdialog"]')
      .findAll('button')
      .find((button) => button.text().includes('放弃并离开'))
    expect(discard).toBeDefined()
    await discard!.trigger('click')

    await new Promise((resolve) => window.setTimeout(resolve, 300))
    expect(router.currentRoute.value.path).toBe('/services')

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('preserves icon view when leaving the editor', async () => {
    const { router, wrapper } = await mountEditorWithEmptyReferences('/services/new?view=icons')

    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await new Promise((resolve) => window.setTimeout(resolve, 300))

    expect(router.currentRoute.value.fullPath).toBe('/services?view=icons')

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('preserves icon view after creating a service', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input, init) => {
      const path = String(input)

      if (path === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
      }

      if (path === '/api/tags') {
        return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
      }

      if (path === '/api/items' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              item: {
                id: 'item_new',
                categoryId: null,
                name: '新服务',
                description: null,
                icon: null,
                iconType: 'emoji',
                credentialHint: null,
                note: null,
                status: 'active',
                sortOrder: 0,
                createdAt: '2026-05-29T00:00:00.000Z',
                updatedAt: '2026-05-29T00:00:00.000Z',
                tags: [],
                endpoints: [],
              },
            }),
            { status: 201 },
          ),
        )
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const router = createTestRouter('/services/new?view=icons')
    await router.isReady()
    const wrapper = mount(ServiceEditorView, {
      global: { plugins: [router] },
    })

    await flushPromises()
    const nameInput = wrapper
      .findAll('label')
      .find((label) => label.text().includes('服务名称'))
      ?.get('input')
    await nameInput!.setValue('新服务')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/services'))
    expect(router.currentRoute.value.query).toMatchObject({ saved: 'created', view: 'icons' })

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('keeps one form mounted and blocks closing and navigation while saving', async () => {
    let resolveCreate!: (response: Response) => void
    const pendingCreate = new Promise<Response>((resolve) => {
      resolveCreate = resolve
    })
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input, init) => {
      const path = String(input)

      if (path === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
      }

      if (path === '/api/tags') {
        return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
      }

      if (path === '/api/items' && init?.method === 'POST') {
        return pendingCreate
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const router = createTestRouter('/services/new?view=icons')
    await router.isReady()
    const wrapper = mount(ServiceEditorView, {
      attachTo: document.body,
      global: {
        plugins: [router],
      },
    })

    await flushPromises()
    const forms = wrapper.findAll('form')
    expect(forms).toHaveLength(1)
    expect(forms[0]!.attributes('id')).toBe('service-editor-form')
    expect(wrapper.find('button[form="service-editor-form"]').exists()).toBe(true)

    const nameInput = wrapper
      .findAll('label')
      .find((label) => label.text().includes('服务名称'))
      ?.get('input')
    await nameInput!.setValue('新服务')
    await forms[0]!.trigger('submit')
    await nextTick()

    expect(wrapper.get('button[aria-label="关闭"]').attributes('disabled')).toBeDefined()
    const cancel = wrapper.findAll('button').find((button) => button.text().trim() === '取消')
    expect(cancel?.attributes('disabled')).toBeDefined()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)

    await router.push('/services')
    await nextTick()
    expect(router.currentRoute.value.path).toBe('/services/new')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)

    resolveCreate(
      new Response(
        JSON.stringify({
          item: {
            id: 'item_new',
            categoryId: null,
            name: '新服务',
            description: null,
            icon: null,
            iconType: 'emoji',
            credentialHint: null,
            note: null,
            status: 'active',
            sortOrder: 0,
            createdAt: '2026-05-29T00:00:00.000Z',
            updatedAt: '2026-05-29T00:00:00.000Z',
            tags: [],
            endpoints: [],
          },
        }),
        { status: 201 },
      ),
    )

    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/services'))
    expect(router.currentRoute.value.query).toMatchObject({ saved: 'created', view: 'icons' })
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('keeps endpoint index and icon-only remove inside each endpoint row', async () => {
    const { wrapper } = await mountEditorWithEmptyReferences()

    await flushPromises()

    const firstRow = wrapper.get('[data-endpoint-row]')
    expect(firstRow.element.firstElementChild?.hasAttribute('data-endpoint-index')).toBe(true)
    expect(firstRow.get('[data-endpoint-index]').text()).toBe('1')
    expect(firstRow.get('[data-endpoint-primary]').findAll('input[type="radio"]')).toHaveLength(1)
    expect(firstRow.find('[data-endpoint-remove]').exists()).toBe(false)

    const addLan = wrapper.findAll('button').find((button) => button.text().includes('内网'))
    expect(addLan).toBeDefined()
    await addLan!.trigger('click')
    await nextTick()

    const rows = wrapper.findAll('[data-endpoint-row]')
    expect(rows).toHaveLength(2)
    for (const [rowIndex, row] of rows.entries()) {
      expect(row.element.firstElementChild?.hasAttribute('data-endpoint-index')).toBe(true)
      expect(row.get('[data-endpoint-index]').text()).toBe(String(rowIndex + 1))
      expect(row.get('[data-endpoint-primary]').findAll('input[type="radio"]')).toHaveLength(1)
      const removeButton = row.get('[data-endpoint-remove]')
      expect(removeButton.text().trim()).toBe('')
      expect(removeButton.attributes('aria-label')).toBe(`移除地址 ${rowIndex + 1}`)
      expect(row.findAll('button')).toHaveLength(1)
    }

    const radios = wrapper.findAll('input[type="radio"]')
    expect((radios[0]!.element as HTMLInputElement).checked).toBe(true)
    expect((radios[1]!.element as HTMLInputElement).checked).toBe(false)
    await radios[1]!.setValue(true)
    const updatedRadios = wrapper.findAll('input[type="radio"]')
    expect((updatedRadios[0]!.element as HTMLInputElement).checked).toBe(false)
    expect((updatedRadios[1]!.element as HTMLInputElement).checked).toBe(true)

    const removeSecond = wrapper.findAll('[data-endpoint-row]')[1]!.get('[data-endpoint-remove]')
    await removeSecond.trigger('click')
    await nextTick()

    const remainingRows = wrapper.findAll('[data-endpoint-row]')
    expect(remainingRows).toHaveLength(1)
    expect((remainingRows[0]!.get('input[type="radio"]').element as HTMLInputElement).checked).toBe(
      true,
    )

    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('keeps saving available during icon discovery and aborts it on unmount', async () => {
    let iconSignal: AbortSignal | undefined
    let iconRequests = 0
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input, init) => {
      const path = String(input)
      if (path === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories: [] }), { status: 200 }))
      }
      if (path === '/api/tags') {
        return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
      }
      if (path === '/api/icons/fetch') {
        iconRequests += 1
        iconSignal = init?.signal ?? undefined
        return new Promise<Response>(() => {})
      }
      if (path === '/api/items' && init?.method === 'POST') {
        return Promise.resolve(Response.json({ item: { id: 'item_new' } }, { status: 201 }))
      }
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const router = createTestRouter('/services/new')
    await router.isReady()
    const wrapper = mount(ServiceEditorView, {
      attachTo: document.body,
      global: { plugins: [router] },
    })

    await flushPromises()
    const nameLabel = wrapper.findAll('label').find((label) => label.text().includes('服务名称'))
    await nameLabel!.get('input').setValue('新服务')
    const urlInput =
      wrapper
        .findAll('label')
        .find((label) => label.text().includes('URL'))
        ?.get('input') ??
      wrapper.findAll('input').find((input) => input.attributes('placeholder') === 'https://...')
    await urlInput!.setValue('https://example.test/app')
    await nextTick()

    const serverFetch = wrapper.findAll('button').find((button) => button.text() === '服务端获取')
    await serverFetch!.trigger('click')
    expect(iconRequests).toBe(1)
    expect(iconSignal?.aborted).toBe(false)

    const save = wrapper.get('button[form="service-editor-form"]')
    expect(save.attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/services'))
    wrapper.unmount()
    expect(iconSignal?.aborted).toBe(true)

    vi.unstubAllGlobals()
  })
})
