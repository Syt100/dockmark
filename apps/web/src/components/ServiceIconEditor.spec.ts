import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { discoverIconInBrowser } from '../ui/serviceIconDiscovery'
import ServiceIconEditor from './ServiceIconEditor.vue'

vi.mock('../ui/serviceIconDiscovery', () => ({
  discoverIconInBrowser: vi.fn<typeof discoverIconInBrowser>(),
}))

const endpoints = [
  {
    label: '公网',
    url: 'https://example.test/app',
    isPrimary: true,
  },
  {
    label: '内网',
    url: 'http://192.168.1.5:8080',
    isPrimary: false,
  },
]

function buttonByText(wrapper: ReturnType<typeof mount>, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text))
  if (!button) throw new Error(`button not found: ${text}`)
  return button
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('ServiceIconEditor', () => {
  it.each([415, 500])(
    'only continues past unsupported image formats (status %i)',
    async (status) => {
      vi.mocked(discoverIconInBrowser).mockImplementation(async function* () {
        for (const ext of ['svg', 'png'])
          yield {
            kind: 'blob',
            blob: new Blob(['image']),
            sourceUrl: 'https://example.test/icon.' + ext,
          }
      })
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          Response.json({ error: { code: 'validation_failed', message: 'rejected' } }, { status }),
        )
        .mockResolvedValueOnce(
          Response.json({
            candidate: {
              kind: 'managed',
              iconType: 'r2',
              icon: 'icons/sha256/' + 'a'.repeat(64) + '.png',
              mimeType: 'image/png',
              byteLength: 10,
              sourceUrl: 'https://example.test/icon.png',
            },
          }),
        )
      vi.stubGlobal('fetch', fetchMock)
      const wrapper = mount(ServiceIconEditor, {
        props: { name: 'Demo', icon: 'A', iconType: 'emoji', endpoints },
      })
      await buttonByText(wrapper, '浏览器获取').trigger('click')
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledTimes(status === 415 ? 2 : 1)
      expect(wrapper.find('[data-icon-candidate]').exists()).toBe(status === 415)
      expect(wrapper.emitted('update:icon')).toBeUndefined()
    },
  )
  it('hosts a pasted image URL only on request, without changing the service endpoint', async () => {
    const url = 'https://static.example.test/mark.svg'
    const icon = `icons/sha256/${'e'.repeat(64)}.png`
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        candidate: {
          kind: 'managed',
          iconType: 'r2',
          icon,
          sourceUrl: url,
          mimeType: 'image/png',
          byteLength: 256,
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(ServiceIconEditor, {
      props: { name: 'Test', icon: url, iconType: 'url', endpoints },
    })
    expect(fetchMock).not.toHaveBeenCalled()
    await buttonByText(wrapper, '托管图片 URL').trigger('click')
    await flushPromises()
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ url, direct: true })
    expect(wrapper.emitted('update:icon')).toBeUndefined()
    await buttonByText(wrapper, '使用此图标').trigger('click')
    expect(wrapper.emitted('update:icon')?.at(-1)).toEqual([icon])
    expect(wrapper.get('select[name="service-icon-source"]').element).toHaveProperty(
      'value',
      endpoints[0]?.url,
    )
  })
  it('defaults automatic discovery to the primary endpoint', () => {
    const wrapper = mount(ServiceIconEditor, {
      props: {
        name: 'Grafana',
        icon: '',
        iconType: 'emoji',
        endpoints,
      },
    })

    expect(wrapper.get('select[name="service-icon-source"]').element).toHaveProperty(
      'value',
      'https://example.test/app',
    )
  })

  it('previews a server result without changing the form until accepted', async () => {
    const key = `icons/sha256/${'a'.repeat(64)}.png`
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidate: {
            kind: 'managed',
            iconType: 'r2',
            icon: key,
            assetUrl: `/api/icon-assets/${key}`,
            sourceUrl: 'https://example.test/icon.png',
            mimeType: 'image/png',
            byteLength: 128,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mount(ServiceIconEditor, {
      props: {
        name: 'Grafana',
        icon: '📊',
        iconType: 'emoji',
        endpoints,
      },
    })

    await buttonByText(wrapper, '服务端获取').trigger('click')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/icons/fetch',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(wrapper.find('[data-icon-candidate]').exists()).toBe(true)
    expect(wrapper.emitted('update:icon')).toBeUndefined()
    expect(wrapper.emitted('update:iconType')).toBeUndefined()

    await buttonByText(wrapper, '使用此图标').trigger('click')

    expect(wrapper.emitted('update:iconType')?.at(-1)).toEqual(['r2'])
    expect(wrapper.emitted('update:icon')?.at(-1)).toEqual([key])
  })

  it('keeps the existing icon when server discovery fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: 'validation_failed', message: '没有找到可用的网站图标' },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    const wrapper = mount(ServiceIconEditor, {
      props: {
        name: 'Grafana',
        icon: '📊',
        iconType: 'emoji',
        endpoints,
      },
    })

    await buttonByText(wrapper, '服务端获取').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('没有找到可用的网站图标')
    expect(wrapper.emitted('update:icon')).toBeUndefined()
    expect(wrapper.emitted('update:iconType')).toBeUndefined()
  })

  it('uses browser discovery without silently calling server discovery', async () => {
    vi.mocked(discoverIconInBrowser).mockImplementation(async function* () {
      yield {
        kind: 'external',
        sourceUrl: 'https://example.test/favicon.ico',
        width: 32,
        height: 32,
      }
    })
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mount(ServiceIconEditor, {
      props: {
        name: 'Grafana',
        icon: '',
        iconType: 'favicon',
        endpoints,
      },
    })

    await buttonByText(wrapper, '浏览器获取').trigger('click')
    await flushPromises()

    expect(discoverIconInBrowser).toHaveBeenCalledWith(
      'https://example.test/app',
      expect.any(AbortSignal),
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(wrapper.find('[data-icon-candidate]').exists()).toBe(true)

    fetchMock.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'validation_failed', message: '图片不可用' } },
        { status: 400 },
      ),
    )
    await buttonByText(wrapper, '服务端托管此图标').trigger('click')
    await flushPromises()
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      url: 'https://example.test/favicon.ico',
      direct: true,
    })
    expect(wrapper.text()).toContain('图片不可用')
    expect(wrapper.emitted('update:icon')).toBeUndefined()

    await buttonByText(wrapper, '使用此图标').trigger('click')
    expect(wrapper.emitted('update:iconType')?.at(-1)).toEqual(['url'])
    expect(wrapper.emitted('update:icon')?.at(-1)).toEqual(['https://example.test/favicon.ico'])
  })

  it('uploads browser-readable icon bytes before previewing a managed candidate', async () => {
    const key = `icons/sha256/${'b'.repeat(64)}.png`
    vi.mocked(discoverIconInBrowser).mockImplementation(async function* () {
      yield {
        kind: 'blob',
        blob: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }),
        sourceUrl: 'https://example.test/icon.png',
      }
    })
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidate: {
            kind: 'managed',
            iconType: 'r2',
            icon: key,
            assetUrl: `/api/icon-assets/${key}`,
            sourceUrl: 'https://example.test/icon.png',
            mimeType: 'image/png',
            byteLength: 4,
          },
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mount(ServiceIconEditor, {
      props: {
        name: 'Grafana',
        icon: '',
        iconType: 'emoji',
        endpoints,
      },
    })

    await buttonByText(wrapper, '浏览器获取').trigger('click')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/icons/upload')
    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeInstanceOf(FormData)
    expect(wrapper.find('[data-icon-candidate]').exists()).toBe(true)
  })

  it('clears a managed R2 key when switching back to a manual icon mode', async () => {
    const key = `icons/sha256/${'c'.repeat(64)}.png`
    const wrapper = mount(ServiceIconEditor, {
      props: {
        name: 'Grafana',
        icon: key,
        iconType: 'r2',
        endpoints,
      },
    })

    await wrapper.get('select[name="service-icon-type"]').setValue('url')

    expect(wrapper.emitted('update:iconType')?.at(-1)).toEqual(['url'])
    expect(wrapper.emitted('update:icon')?.at(-1)).toEqual([''])
  })

  it('aborts a pending server request when the user cancels', async () => {
    let capturedSignal: AbortSignal | undefined
    const pending = new Promise<Response>(() => {})
    let callCount = 0
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      callCount += 1
      capturedSignal = init?.signal ?? undefined
      return pending
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(ServiceIconEditor, {
      props: { name: 'Grafana', icon: '📊', iconType: 'emoji', endpoints },
    })

    await buttonByText(wrapper, '服务端获取').trigger('click')
    expect(callCount).toBe(1)
    expect(capturedSignal?.aborted).toBe(false)
    await buttonByText(wrapper, '取消获取').trigger('click')

    expect(capturedSignal?.aborted).toBe(true)
    expect(wrapper.text()).not.toContain('服务端获取中...')
    expect(wrapper.find('[data-icon-candidate]').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.emitted('update:icon')).toBeUndefined()
  })

  it('ignores a late result from a superseded request', async () => {
    const resolvers: Array<(response: Response) => void> = []
    const signals: AbortSignal[] = []
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      signals.push(init?.signal as AbortSignal)
      return new Promise<Response>((resolve) => {
        resolvers.push(resolve)
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(ServiceIconEditor, {
      props: { name: 'Grafana', icon: '📊', iconType: 'emoji', endpoints },
    })

    await buttonByText(wrapper, '服务端获取').trigger('click')
    await wrapper.get('select[name="service-icon-source"]').setValue(endpoints[1]!.url)
    expect(signals[0]?.aborted).toBe(true)
    await buttonByText(wrapper, '服务端获取').trigger('click')
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const makeCandidate = (key: string, sourceUrl: string) =>
      Response.json({
        candidate: {
          kind: 'managed',
          iconType: 'r2',
          icon: `icons/sha256/${key.repeat(64)}.png`,
          assetUrl: `api/icon-assets/${key}`,
          sourceUrl,
          mimeType: 'image/png',
          byteLength: 64,
        },
      })
    // The older request settles last and must not replace the newer preview.
    resolvers[1]!(makeCandidate('b', 'https://example.test/new.png'))
    await flushPromises()
    resolvers[0]!(makeCandidate('a', 'https://example.test/stale.png'))
    await flushPromises()

    expect(wrapper.text()).toContain('https://example.test/new.png')
    expect(wrapper.text()).not.toContain('https://example.test/stale.png')
    expect(wrapper.text()).not.toContain('服务端获取中...')
  })

  it('aborts pending discovery when the editor unmounts', async () => {
    let signal: AbortSignal | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_input, init) => {
        signal = init?.signal ?? undefined
        return new Promise<Response>(() => {})
      }),
    )
    const wrapper = mount(ServiceIconEditor, {
      props: { name: 'Grafana', icon: '📊', iconType: 'emoji', endpoints },
    })
    await buttonByText(wrapper, '服务端获取').trigger('click')
    expect(signal?.aborted).toBe(false)
    wrapper.unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('cancels pending discovery when the icon is changed manually', async () => {
    let signal: AbortSignal | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_input, init) => {
        signal = init?.signal ?? undefined
        return new Promise<Response>(() => {})
      }),
    )
    const wrapper = mount(ServiceIconEditor, {
      props: { name: 'Grafana', icon: '📊', iconType: 'emoji', endpoints },
    })
    await buttonByText(wrapper, '服务端获取').trigger('click')
    expect(signal?.aborted).toBe(false)
    await wrapper.get('input[name="service-icon-value"]').setValue('🖼️')
    expect(signal?.aborted).toBe(true)
    expect(wrapper.text()).not.toContain('服务端获取中...')
  })

  it('passes the cancel signal into browser discovery and stops on abort', async () => {
    let release!: () => void
    vi.mocked(discoverIconInBrowser).mockImplementation(async function* (_url, signal) {
      await new Promise<void>((resolve) => {
        release = resolve
        signal?.addEventListener('abort', () => resolve(), { once: true })
      })
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
      yield { kind: 'external' as const, sourceUrl: 'https://example.test/late.ico' }
    })
    const wrapper = mount(ServiceIconEditor, {
      props: { name: 'Grafana', icon: '', iconType: 'favicon', endpoints },
    })
    await buttonByText(wrapper, '浏览器获取').trigger('click')
    await buttonByText(wrapper, '取消获取').trigger('click')
    release()
    await flushPromises()

    expect(discoverIconInBrowser).toHaveBeenCalledWith(
      'https://example.test/app',
      expect.any(AbortSignal),
    )
    expect(wrapper.find('[data-icon-candidate]').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('浏览器获取中...')
  })
})
