import { mount } from '@vue/test-utils'
import { RouterView, createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'

import ServicesView from './ServicesView.vue'
import ServiceEditorView from './ServiceEditorView.vue'

function serviceItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'item_1',
    categoryId: 'cat_photos',
    name: 'Immich',
    description: '照片服务',
    icon: null,
    iconType: 'emoji',
    credentialHint: null,
    note: null,
    status: 'active',
    sortOrder: 0,
    createdAt: '2026-05-29T00:00:00.000Z',
    updatedAt: '2026-05-29T00:00:00.000Z',
    endpoints: [
      {
        id: 'endpoint_1',
        itemId: 'item_1',
        label: '公网',
        url: 'https://photos.example.com',
        kind: 'public',
        isPrimary: true,
        sortOrder: 0,
        createdAt: '2026-05-29T00:00:00.000Z',
        updatedAt: '2026-05-29T00:00:00.000Z',
      },
    ],
    tags: [],
    ...overrides,
  }
}

function categoryItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cat_photos',
    name: '照片分类',
    slug: 'photos',
    icon: '📷',
    color: null,
    sortOrder: 0,
    createdAt: '2026-05-29T00:00:00.000Z',
    updatedAt: '2026-05-29T00:00:00.000Z',
    ...overrides,
  }
}

function mockServices(items = [serviceItem()], categories = [categoryItem()]) {
  return vi.fn<typeof fetch>().mockImplementation((input) => {
    const path = String(input)

    if (path === '/api/items') {
      return Promise.resolve(new Response(JSON.stringify({ items }), { status: 200 }))
    }

    if (path === '/api/categories') {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            categories,
          }),
          { status: 200 },
        ),
      )
    }

    if (path === '/api/tags') {
      return Promise.resolve(new Response(JSON.stringify({ tags: [] }), { status: 200 }))
    }

    return Promise.resolve(new Response('{}', { status: 404 }))
  })
}

function createTestRouter(initialPath: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/services',
        name: 'services',
        component: ServicesView,
        children: [
          { path: 'new', name: 'service-new', component: ServiceEditorView },
          { path: ':id/edit', name: 'service-edit', component: ServiceEditorView },
        ],
      },
    ],
  })

  router.push(initialPath)
  return router
}

describe('ServicesView', () => {
  it('uses a shared card view with search always visible and extra filters collapsed', async () => {
    const fetchMock = mockServices()
    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter('/services')
    await router.isReady()
    const wrapper = mount(ServicesView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))

    expect(wrapper.text()).toContain('照片分类')
    expect(wrapper.find('[aria-label="卡片视图"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[aria-label="列表视图"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('input[aria-label="搜索服务"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="展开筛选"]').exists()).toBe(true)
    expect(wrapper.get('[data-service-filter-collapse]').attributes('data-state')).toBe('closed')
    expect(wrapper.get('#service-filters').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('a[aria-label="编辑服务"]').attributes('href')).toBe(
      '/services/item_1/edit',
    )

    await wrapper.get('input[aria-label="搜索服务"]').setValue('不存在')
    expect(wrapper.text()).toContain('没有符合筛选条件的服务')

    vi.unstubAllGlobals()
  })

  it('expands and collapses the extra filter form without replacing the collapse container', async () => {
    vi.stubGlobal('fetch', mockServices())
    const router = createTestRouter('/services')
    await router.isReady()
    const wrapper = mount(ServicesView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))
    const collapse = wrapper.get('[data-service-filter-collapse]')
    const filterPanel = wrapper.get('#service-filters')

    await wrapper.get('[aria-label="展开筛选"]').trigger('click')

    expect(collapse.attributes('data-state')).toBe('open')
    expect(filterPanel.attributes('aria-hidden')).toBe('false')
    expect(wrapper.find('input[aria-label="搜索服务"]').exists()).toBe(true)
    expect(wrapper.find('select[aria-label="按分类筛选服务"]').exists()).toBe(true)
    expect(wrapper.find('select[aria-label="按状态筛选服务"]').exists()).toBe(true)
    expect(wrapper.find('select[aria-label="按标签筛选服务"]').exists()).toBe(true)

    await wrapper.get('select[aria-label="按状态筛选服务"]').setValue('hidden')
    expect(wrapper.get('[aria-label="收起筛选"]').text()).toContain('1')
    expect(wrapper.findAll('button').some((button) => button.text() === '清空筛选')).toBe(true)

    await wrapper.get('[aria-label="收起筛选"]').trigger('click')

    expect(collapse.attributes('data-state')).toBe('closed')
    expect(filterPanel.attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('[data-service-filter-collapse]').exists()).toBe(true)

    await wrapper
      .findAll('button')
      .find((button) => button.text() === '清空筛选')
      ?.trigger('click')
    expect(
      (wrapper.get('select[aria-label="按状态筛选服务"]').element as HTMLSelectElement).value,
    ).toBe('')

    vi.unstubAllGlobals()
  })

  it('switches to a list rendering without reloading the shared service data', async () => {
    const fetchMock = mockServices()
    vi.stubGlobal('fetch', fetchMock)
    const router = createTestRouter('/services')
    await router.isReady()
    const wrapper = mount(ServicesView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))
    const itemsRequestsBefore = fetchMock.mock.calls.filter(
      ([input]) => String(input) === '/api/items',
    ).length

    await wrapper.get('[aria-label="列表视图"]').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.query.view).toBe('list'))

    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.find('[aria-label="列表视图"]').attributes('aria-pressed')).toBe('true')
    expect(fetchMock.mock.calls.filter(([input]) => String(input) === '/api/items')).toHaveLength(
      itemsRequestsBefore,
    )

    vi.unstubAllGlobals()
  })

  it('preserves list view while entering and leaving the service editor', async () => {
    vi.stubGlobal('fetch', mockServices())
    const router = createTestRouter('/services?view=list')
    await router.isReady()
    const wrapper = mount(ServicesView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))
    const editLink = wrapper.findAll('a').find((link) => link.text() === '编辑')
    expect(editLink?.attributes('href')).toContain('view=list')

    await router.push('/services/item_1/edit?view=list')
    await router.push({ path: '/services', query: { saved: 'updated', view: 'list' } })

    expect(router.currentRoute.value.query.view).toBe('list')

    vi.unstubAllGlobals()
  })

  it('switches to icon view with category chips and one continuous grid without reloading services', async () => {
    const categories = [
      categoryItem(),
      categoryItem({ id: 'cat_dev', name: '开发分类', slug: 'dev', icon: '🛠️', sortOrder: 1 }),
      categoryItem({ id: 'cat_empty', name: '空分类', slug: 'empty', icon: null, sortOrder: 2 }),
    ]
    const items = [
      serviceItem({ id: 'item_dev', categoryId: 'cat_dev', name: 'Gitea' }),
      serviceItem({ id: 'item_uncategorized', categoryId: null, name: '临时笔记' }),
      serviceItem({ id: 'item_photo_a', categoryId: 'cat_photos', name: 'Immich' }),
      serviceItem({ id: 'item_photo_b', categoryId: 'cat_photos', name: 'Jellyfin' }),
    ]
    const fetchMock = mockServices(items, categories)
    vi.stubGlobal('fetch', fetchMock)
    const router = createTestRouter('/services')
    await router.isReady()
    const wrapper = mount(RouterView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))
    const itemsRequestsBefore = fetchMock.mock.calls.filter(
      ([input]) => String(input) === '/api/items',
    ).length

    const iconViewButton = wrapper.get('[aria-label="图标视图"]')
    await iconViewButton.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.query.view).toBe('icons'))

    expect(iconViewButton.attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('table').exists()).toBe(false)
    const tileNames = () =>
      wrapper
        .findAll('[data-services-icon-grid] .dm-icon-tile')
        .map((tile) => tile.get('[data-service-tile-name]').text())

    expect(tileNames()).toEqual(['Immich', 'Jellyfin', 'Gitea', '临时笔记'])
    expect(fetchMock.mock.calls.filter(([input]) => String(input) === '/api/items')).toHaveLength(
      itemsRequestsBefore,
    )

    const chips = wrapper.get('[role="group"][aria-label="按分类切换服务"]')
    expect(chips.text()).toContain('全部')
    expect(chips.text()).toContain('照片分类')
    expect(chips.text()).toContain('开发分类')
    expect(chips.text()).toContain('未分类')
    expect(chips.text()).not.toContain('空分类')

    await chips
      .findAll('button')
      .find((button) => button.text().includes('开发分类'))
      ?.trigger('click')
    expect(tileNames()).toEqual(['Gitea'])

    await wrapper.get('[aria-label="展开筛选"]').trigger('click')
    expect(wrapper.find('select[aria-label="按分类筛选服务"]').exists()).toBe(false)
    expect(wrapper.find('select[aria-label="按状态筛选服务"]').exists()).toBe(true)
    expect(wrapper.find('select[aria-label="按标签筛选服务"]').exists()).toBe(true)

    await wrapper.get('select[aria-label="按状态筛选服务"]').setValue('hidden')
    expect(wrapper.get('[aria-label="收起筛选"]').text()).toContain('1')

    vi.unstubAllGlobals()
  })

  it('offers switching to all categories when the selected icon category has no matches', async () => {
    const categories = [
      categoryItem(),
      categoryItem({ id: 'cat_dev', name: '开发分类', slug: 'dev', icon: '🛠️', sortOrder: 1 }),
    ]
    const items = [
      serviceItem({ id: 'item_photo', categoryId: 'cat_photos', name: 'Immich' }),
      serviceItem({ id: 'item_dev', categoryId: 'cat_dev', name: 'Gitea' }),
    ]
    vi.stubGlobal('fetch', mockServices(items, categories))
    const router = createTestRouter('/services?view=icons')
    await router.isReady()
    const wrapper = mount(RouterView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))
    const search = wrapper.get('input[aria-label="搜索服务"]')
    await search.setValue('Immich')
    await vi.waitFor(() => expect(wrapper.findAll('.dm-icon-tile')).toHaveLength(1))

    const chips = wrapper.get('[role="group"][aria-label="按分类切换服务"]')
    await chips
      .findAll('button')
      .find((button) => button.text().includes('开发分类'))
      ?.trigger('click')

    expect(wrapper.text()).toContain('当前分类下没有符合条件的服务')
    expect(wrapper.findAll('.dm-icon-tile')).toHaveLength(0)
    expect((search.element as HTMLInputElement).value).toBe('Immich')

    const showAll = wrapper.findAll('button').find((button) => button.text() === '查看全部分类')
    expect(showAll).toBeDefined()
    await showAll!.trigger('click')

    expect(wrapper.findAll('.dm-icon-tile')).toHaveLength(1)
    expect(wrapper.text()).toContain('Immich')
    expect((search.element as HTMLInputElement).value).toBe('Immich')

    vi.unstubAllGlobals()
  })

  it('preserves icon view in create and edit links', async () => {
    vi.stubGlobal('fetch', mockServices())
    const router = createTestRouter('/services?view=icons')
    await router.isReady()
    const wrapper = mount(RouterView, { global: { plugins: [router] } })

    await vi.waitFor(() => expect(wrapper.text()).toContain('Immich'))
    expect(wrapper.get('a[aria-label="编辑服务"]').attributes('href')).toBe(
      '/services/item_1/edit?view=icons',
    )
    const newServiceLink = wrapper.findAll('a').find((link) => link.text().includes('新建服务'))
    expect(newServiceLink?.attributes('href')).toBe('/services/new?view=icons')

    vi.unstubAllGlobals()
  })
})
