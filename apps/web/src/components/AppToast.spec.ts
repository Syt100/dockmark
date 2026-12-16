import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dismissToast, showToast, useToast } from '../composables/toast'
import AppToast from './AppToast.vue'

describe('AppToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    dismissToast()
  })

  afterEach(() => {
    dismissToast()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('shows a toast and dismisses it after the configured duration', async () => {
    showToast('服务已保存', { durationMs: 1200 })

    expect(useToast().toast.value).toMatchObject({
      message: '服务已保存',
      tone: 'success',
    })

    const wrapper = mount(AppToast, { attachTo: document.body })
    await nextTick()
    expect(document.body.textContent).toContain('服务已保存')

    vi.advanceTimersByTime(1199)
    expect(useToast().toast.value).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(useToast().toast.value).toBeNull()

    await flushPromises()
    wrapper.unmount()
  })

  it('lets the user dismiss the toast manually', async () => {
    showToast('地址已复制')

    const wrapper = mount(AppToast, { attachTo: document.body })
    await nextTick()

    const closeButton = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="关闭提示"]',
    )
    expect(closeButton).not.toBeNull()
    closeButton?.click()
    await nextTick()

    expect(useToast().toast.value).toBeNull()
    expect(document.body.querySelector('[data-app-toast]')).toBeNull()

    wrapper.unmount()
  })
})
