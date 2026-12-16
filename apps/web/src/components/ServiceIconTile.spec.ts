import { RouterLinkStub, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import ServiceIconTile from './ServiceIconTile.vue'

function serviceItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'item_1',
    categoryId: 'cat_photos',
    name: 'Immich',
    description: '照片服务描述',
    icon: '📷',
    iconType: 'emoji',
    credentialHint: '账号见 Vaultwarden',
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

function mountTile(item: Record<string, unknown>, editTo = '/services/item_1/edit?view=icons') {
  return mount(ServiceIconTile, {
    props: {
      item: item as never,
      editTo,
    },
    global: {
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

describe('ServiceIconTile', () => {
  it('shows only the service name and icon while linking to the primary endpoint', () => {
    const wrapper = mountTile(serviceItem())
    const openLink = wrapper.get('a[target="_blank"]')

    expect(openLink.attributes('href')).toBe('https://photos.example.com')
    expect(openLink.attributes('rel')).toBe('noopener noreferrer')
    expect(wrapper.text()).toContain('Immich')
    expect(wrapper.text()).not.toContain('照片服务描述')
    expect(wrapper.text()).not.toContain('账号见 Vaultwarden')
    expect(wrapper.text()).not.toContain('https://photos.example.com')

    const editLink = wrapper.getComponent(RouterLinkStub)
    expect(editLink.props('to')).toBe('/services/item_1/edit?view=icons')
    expect(editLink.attributes('aria-label')).toBe('编辑服务')
    expect(editLink.classes()).toContain('dm-icon-tile-edit')
  })

  it('does not make a tile without an endpoint an open link', () => {
    const wrapper = mountTile(serviceItem({ endpoints: [] }))

    expect(wrapper.find('a[target="_blank"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Immich')
    expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(true)
  })

  it('dims non-active services and exposes their status to assistive technology', () => {
    const hidden = mountTile(serviceItem({ status: 'hidden' }))
    expect(hidden.get('article').classes()).toContain('opacity-75')
    expect(hidden.get('a[target="_blank"]').text()).toContain('隐藏')
    expect(hidden.get('a[target="_blank"]').attributes('aria-label')).toContain('隐藏')

    const archived = mountTile(serviceItem({ status: 'archived' }))
    expect(archived.get('article').classes()).toContain('opacity-60')
    expect(archived.get('a[target="_blank"]').text()).toContain('归档')
  })
})
