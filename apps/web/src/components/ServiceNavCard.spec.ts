import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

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
  it('uses the primary endpoint as the card-wide open action with an icon-only edit action', () => {
    const wrapper = mountCard()

    const openLink = wrapper.get('a[aria-label="打开 Immich：公网"]')
    expect(openLink.attributes('href')).toBe('https://photos.example.test')
    expect(openLink.classes()).toContain('after:absolute')
    expect(openLink.classes()).toContain('after:inset-0')
    expect(wrapper.get('article').classes()).toContain('relative')

    const editLink = wrapper.get('a[aria-label="编辑服务"]')
    expect(editLink.attributes('href')).toBe('/services/item_immich/edit')
    expect(editLink.text()).toBe('')
    expect(editLink.classes()).toContain('z-10')
    expect(editLink.classes().some((className) => className.includes('opacity-0'))).toBe(false)
  })

  it('keeps secondary endpoints in a collapsed details disclosure', () => {
    const wrapper = mountCard()

    const details = wrapper.get('details')
    expect(details.attributes('open')).toBeUndefined()
    expect(details.classes()).toContain('relative')
    expect(details.classes()).toContain('z-10')
    expect(details.text()).toContain('其他地址')
    expect(details.text()).toContain('1')
    expect(wrapper.get('a[href="http://192.168.1.10:2283"]').text()).toContain('内网')
  })

  it('shows an empty state without an open link when no endpoint exists', () => {
    const wrapper = mountCard({ endpoints: [] })

    expect(wrapper.text()).toContain('未配置地址')
    expect(wrapper.find('a[target="_blank"]').exists()).toBe(false)
    expect(wrapper.find('details').exists()).toBe(false)
  })
})
