import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { dismissToast, useToast } from '../composables/toast'
import ServiceNavCard from './ServiceNavCard.vue'

const item = {
  id: 'item_immich',
  categoryId: null,
  name: 'Immich',
  description: '照片备份、家庭相册与移动端同步。这个描述可能会在窄卡片里换成多行。',
  icon: null,
  iconType: 'favicon' as const,
  credentialHint: null,
  note: null,
  status: 'active' as const,
  sortOrder: 0,
  createdAt: '2026-05-29T00:00:00.000Z',
  updatedAt: '2026-05-29T00:00:00.000Z',
  tags: [],
  endpoints: [
    {
      id: 'end_1',
      itemId: 'item_immich',
      label: '公网',
      url: 'https://photos.example.test',
      kind: 'public' as const,
      isPrimary: true,
      sortOrder: 0,
      createdAt: '2026-05-29T00:00:00.000Z',
      updatedAt: '2026-05-29T00:00:00.000Z',
    },
    {
      id: 'end_2',
      itemId: 'item_immich',
      label: '内网',
      url: 'http://192.168.1.10:2283',
      kind: 'lan' as const,
      isPrimary: false,
      sortOrder: 1,
      createdAt: '2026-05-29T00:00:00.000Z',
      updatedAt: '2026-05-29T00:00:00.000Z',
    },
  ],
}

function mountCard(overrides: Record<string, unknown> = {}) {
  return mount(ServiceNavCard, {
    props: {
      item: { ...item, ...overrides },
      editTo: '/services/item_immich/edit',
    },
    global: {
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })
}

describe('ServiceNavCard', () => {
  afterEach(() => {
    dismissToast()
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('uses the primary endpoint as the card-wide open action with an icon-only edit action', () => {
    const wrapper = mountCard()

    const openLink = wrapper.get('a[aria-label="打开 Immich：公网"]')
    expect(openLink.attributes('href')).toBe('https://photos.example.test')
    expect(openLink.classes()).toContain('after:absolute')
    expect(openLink.classes()).toContain('after:inset-0')
    expect(openLink.get('.dm-arrow').classes()).toContain('dm-arrow')
    expect(wrapper.get('article').classes()).toContain('relative')

    const editLink = wrapper.get('a[aria-label="编辑服务"]')
    expect(editLink.attributes('href')).toBe('/services/item_immich/edit')
    expect(editLink.text()).toBe('')
    expect(editLink.classes()).toContain('z-10')
    expect(editLink.classes().some((className) => className.includes('opacity-0'))).toBe(false)
  })

  it('toggles secondary endpoints with an accessible animated disclosure', async () => {
    const wrapper = mountCard()

    const toggle = wrapper.get('button[aria-controls]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.text()).toContain('其他地址')
    expect(toggle.text()).toContain('1')

    const collapse = wrapper.get(`[id="${toggle.attributes('aria-controls')}"]`)
    expect(collapse.classes()).toContain('dm-collapse')
    expect(collapse.classes()).not.toContain('is-open')
    expect(collapse.attributes('aria-hidden')).toBe('true')
    expect(collapse.get('a[href="http://192.168.1.10:2283"]').text()).toContain('内网')
    expect(collapse.get('a[href="http://192.168.1.10:2283"]').classes()).toContain(
      'dm-collapse-item',
    )

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.get('.dm-disclosure-chevron').classes()).toContain('is-open')
    expect(collapse.classes()).toContain('is-open')
    expect(collapse.attributes('aria-hidden')).toBe('false')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(collapse.classes()).not.toContain('is-open')
  })

  it('shows an empty state without an open link when no endpoint exists', () => {
    const wrapper = mountCard({ endpoints: [] })

    expect(wrapper.text()).toContain('未配置地址')
    expect(wrapper.find('a[target="_blank"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-controls]').exists()).toBe(false)
  })

  it('copies the primary endpoint URL without opening the card link', async () => {
    const writeText = vi.fn<(data: string) => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const wrapper = mountCard()

    await wrapper.get('button[aria-label="复制主地址"]').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('https://photos.example.test')
    expect(useToast().toast.value?.message).toBe('地址已复制')
  })
})
