import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PasswordInput from './PasswordInput.vue'

describe('PasswordInput', () => {
  it('links its label and toggles the input type', async () => {
    const wrapper = mount(PasswordInput, {
      attrs: { autocomplete: 'current-password', name: 'password' },
      props: { id: 'login-password', label: '密码', modelValue: '' },
    })

    const input = wrapper.get('input')
    expect(wrapper.get('label').attributes('for')).toBe('login-password')
    expect(input.attributes('name')).toBe('password')
    expect(input.attributes('type')).toBe('password')

    const toggle = wrapper.get('button[aria-label="显示密码"]')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBe('login-password')

    await toggle.trigger('click')

    expect(wrapper.get('input').attributes('type')).toBe('text')
    expect(wrapper.get('button[aria-label="隐藏密码"]').attributes('aria-pressed')).toBe('true')
  })

  it('emits typed values', async () => {
    const wrapper = mount(PasswordInput, {
      props: { id: 'login-password', label: '密码', modelValue: '' },
    })

    await wrapper.get('input').setValue('correct horse battery staple')

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['correct horse battery staple'])
  })
})
