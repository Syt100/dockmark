import { flushPromises, mount } from '@vue/test-utils'
import { RouterView, createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import CategoriesView from './CategoriesView.vue'
import CategoryEditorView from './CategoryEditorView.vue'

function createTestRouter(path = '/categories') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/categories',
        name: 'categories',
        component: CategoriesView,
      },
    ],
  })

  router.push(path)
  return router
}

describe('CategoriesView', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.body.style.overflow = ''
    vi.unstubAllGlobals()
  })

  it('filters categories by search query', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          categories: [
            {
              id: 'cat_media',
              name: '媒体与相册',
              slug: 'media',
              icon: '🎞️',
              color: '#2563eb',
              sortOrder: 10,
              createdAt: '2026-05-29T00:00:00.000Z',
              updatedAt: '2026-05-29T00:00:00.000Z',
            },
            {
              id: 'cat_infra',
              name: '基础设施',
              slug: 'infrastructure',
              icon: '🧰',
              color: '#475569',
              sortOrder: 20,
              createdAt: '2026-05-29T00:00:00.000Z',
              updatedAt: '2026-05-29T00:00:00.000Z',
            },
          ],
        }),
        { status: 200 },
      ),
    )

    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(CategoriesView, {
      global: {
        plugins: [router],
        stubs: {
          RouterView: true,
        },
      },
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('媒体与相册')
      expect(wrapper.text()).toContain('基础设施')
    })

    const input = wrapper.find('input[aria-label="搜索分类"]')
    expect(input.exists()).toBe(true)

    await input.setValue('infra')

    expect(wrapper.text()).not.toContain('媒体与相册')
    expect(wrapper.text()).toContain('基础设施')

    await input.setValue('不存在')

    expect(wrapper.text()).toContain('没有符合搜索条件的分类')
  })

  it('shows saved feedback and reloads after returning from an editor', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          categories: [],
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter('/categories?saved=updated')
    await router.isReady()

    const wrapper = mount(CategoriesView, {
      global: {
        plugins: [router],
        stubs: {
          RouterView: true,
        },
      },
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('分类已保存')
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await router.push('/categories/new')
    await router.push('/categories?saved=created')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('分类已创建')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })

  it('deletes categories through confirmation feedback and reloads', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input, init) => {
      if (String(input) === '/api/categories/cat_media' && init?.method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }))
      }

      return Promise.resolve(
        new Response(
          JSON.stringify({
            categories: [
              {
                id: 'cat_media',
                name: '媒体与相册',
                slug: 'media',
                icon: '',
                color: null,
                sortOrder: 10,
                createdAt: '2026-05-29T00:00:00.000Z',
                updatedAt: '2026-05-29T00:00:00.000Z',
              },
            ],
          }),
          { status: 200 },
        ),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(CategoriesView, {
      global: {
        plugins: [router],
        stubs: {
          RouterView: true,
        },
      },
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('媒体与相册')
    })

    await wrapper
      .findAll('button')
      .find((button) => button.text() === '删除')
      ?.trigger('click')
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('确认删除分类“媒体与相册”？服务会变为未分类。')
    })
    ;(
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent === '确认删除',
      ) as HTMLButtonElement
    ).click()
    await flushPromises()

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('分类已删除')
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/categories/cat_media',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('remounts the editor when the route switches to another category', async () => {
    const categories = [
      {
        id: 'cat_a',
        name: '分类 A',
        slug: 'a',
        icon: '',
        color: null,
        sortOrder: 1,
        createdAt: '2026-05-29T00:00:00.000Z',
        updatedAt: '2026-05-29T00:00:00.000Z',
      },
      {
        id: 'cat_b',
        name: '分类 B',
        slug: 'b',
        icon: '',
        color: null,
        sortOrder: 2,
        createdAt: '2026-05-29T00:00:00.000Z',
        updatedAt: '2026-05-29T00:00:00.000Z',
      },
    ]
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input, init) => {
      const url = String(input)
      const category = categories.find((item) => url === `/api/categories/${item.id}`)

      if (url === '/api/categories') {
        return Promise.resolve(new Response(JSON.stringify({ categories }), { status: 200 }))
      }

      if (category && init?.method === 'PATCH') {
        return Promise.resolve(new Response(JSON.stringify({ category }), { status: 200 }))
      }

      if (category) {
        return Promise.resolve(new Response(JSON.stringify({ category }), { status: 200 }))
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/categories',
          name: 'categories',
          component: CategoriesView,
          children: [{ path: ':id/edit', name: 'category-edit', component: CategoryEditorView }],
        },
      ],
    })
    await router.push('/categories/cat_a/edit')
    await router.isReady()
    const wrapper = mount(RouterView, { global: { plugins: [router] } })

    await vi.waitFor(() => {
      expect((wrapper.get('#category-editor-form input').element as HTMLInputElement).value).toBe(
        '分类 A',
      )
    })

    await wrapper.get('#category-editor-form input').setValue('分类 A 修改')
    await router.push('/categories/cat_b/edit')
    await vi.waitFor(() => expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true))
    await wrapper
      .get('[role="alertdialog"]')
      .findAll('button')
      .find((button) => button.text().includes('放弃并离开'))!
      .trigger('click')

    await vi.waitFor(
      () => {
        expect(router.currentRoute.value.path).toBe('/categories/cat_b/edit')
        expect(wrapper.findAll('#category-editor-form')).toHaveLength(1)
        expect((wrapper.get('#category-editor-form input').element as HTMLInputElement).value).toBe(
          '分类 B',
        )
      },
      { timeout: 2000 },
    )

    await wrapper.get('#category-editor-form input').setValue('分类 B 修改')
    await wrapper.get('#category-editor-form').trigger('submit')
    await vi.waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([input, init]) => String(input) === '/api/categories/cat_b' && init?.method === 'PATCH',
      )
      expect(patchCall).toBeTruthy()
      expect(JSON.parse(String(patchCall?.[1]?.body))).toMatchObject({ name: '分类 B 修改' })
    })

    wrapper.unmount()
  })

  it('closes an open delete confirmation when navigation enters the category editor', async () => {
    const category = {
      id: 'cat_a',
      name: '分类 A',
      slug: 'a',
      icon: '',
      color: null,
      sortOrder: 1,
      createdAt: '2026-05-29T00:00:00.000Z',
      updatedAt: '2026-05-29T00:00:00.000Z',
    }
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const url = String(input)

      if (url === '/api/categories') {
        return Promise.resolve(
          new Response(JSON.stringify({ categories: [category] }), { status: 200 }),
        )
      }

      if (url === `/api/categories/${category.id}`) {
        return Promise.resolve(new Response(JSON.stringify({ category }), { status: 200 }))
      }

      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/categories',
          name: 'categories',
          component: CategoriesView,
          children: [{ path: ':id/edit', name: 'category-edit', component: CategoryEditorView }],
        },
      ],
    })
    await router.push('/categories')
    await router.isReady()
    const wrapper = mount(RouterView, {
      attachTo: document.body,
      global: { plugins: [router] },
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('分类 A')
    })
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '删除')
      ?.trigger('click')
    await vi.waitFor(() => {
      expect(
        document.body.querySelector('[role="dialog"][aria-label="确认删除"]')?.textContent,
      ).toContain('确认删除分类“分类 A”？服务会变为未分类。')
    })

    await router.push('/categories/cat_a/edit')

    await vi.waitFor(() => {
      expect(document.body.querySelector('[role="dialog"][aria-label="确认删除"]')).toBeNull()
      const input = wrapper.get('#category-editor-form input').element as HTMLInputElement
      expect(input.value).toBe('分类 A')
      expect(input.closest('[inert], [aria-hidden="true"]')).toBeNull()
      input.focus()
      expect(document.activeElement).toBe(input)
    })
    wrapper.unmount()
  })
})
