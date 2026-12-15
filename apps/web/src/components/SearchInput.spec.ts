import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import SearchInput from './SearchInput.vue'

describe('SearchInput', () => {
  it('emits typed values with the shared control class', async () => {
    const wrapper = mount(SearchInput, {
      props: {
        modelValue: '',
        label: '搜索服务',
        placeholder: '服务、URL 或标签',
      },
    })

    const input = wrapper.get('input')
    expect(input.attributes('aria-label')).toBe('搜索服务')
    expect(input.classes()).toContain('dm-control')

    await input.setValue('immich')

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['immich'])
  })

  it('clears a non-empty search and returns focus to the input', async () => {
    const wrapper = mount(SearchInput, {
      attachTo: document.body,
      props: {
        modelValue: '',
        label: '搜索服务',
        placeholder: '服务、URL 或标签',
      },
    })

    expect(wrapper.find('button[aria-label="清空搜索"]').exists()).toBe(false)

    await wrapper.setProps({ modelValue: 'immich' })

    const input = wrapper.get('input')
    await wrapper.get('button[aria-label="清空搜索"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([''])
    expect(document.activeElement).toBe(input.element)

    wrapper.unmount()
  })

  it('focuses the input when "/" is pressed outside of editable fields', async () => {
    const wrapper = mount(SearchInput, {
      attachTo: document.body,
      props: {
        modelValue: '',
        label: '搜索服务',
        placeholder: '服务、URL 或标签',
        shortcut: true,
      },
    })

    const input = wrapper.get('input')
    expect(wrapper.find('kbd').exists()).toBe(true)

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '/' }),
    )
    expect(document.activeElement).toBe(input.element)

    input.element.blur()
    const otherInput = document.createElement('input')
    document.body.appendChild(otherInput)
    otherInput.focus()
    otherInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: '/' }))

    expect(document.activeElement).toBe(otherInput)

    otherInput.remove()
    wrapper.unmount()
  })

  it('ignores "/" while a modal dialog is open', async () => {
    const wrapper = mount(SearchInput, {
      attachTo: document.body,
      props: {
        modelValue: '',
        label: '搜索服务',
        placeholder: '服务、URL 或标签',
        shortcut: true,
      },
    })
    const input = wrapper.get('input')
    const modal = document.createElement('div')
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '/' }),
    )
    expect(document.activeElement).not.toBe(input.element)

    modal.remove()
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '/' }),
    )
    expect(document.activeElement).toBe(input.element)
    wrapper.unmount()
  })

  it('ignores "/" when the search input is inside an inert background', async () => {
    const wrapper = mount(SearchInput, {
      attachTo: document.body,
      props: {
        modelValue: '',
        label: '搜索服务',
        placeholder: '服务、URL 或标签',
        shortcut: true,
      },
    })
    const input = wrapper.get('input')
    wrapper.element.setAttribute('inert', '')
    wrapper.element.setAttribute('aria-hidden', 'true')

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '/' }),
    )

    expect(document.activeElement).not.toBe(input.element)
    wrapper.unmount()
  })
})
