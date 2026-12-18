import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ImportExportView from './ImportExportView.vue'

const timestamp = '2026-06-21T00:00:00.000Z'

function createFile(contents: string) {
  return {
    name: 'dockmark.json',
    text: () => Promise.resolve(contents),
  } as File
}

function jsonResponse(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  )
}

function mountView() {
  return mount(ImportExportView, {
    global: {
      stubs: {
        AppLinkButton: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })
}

function getButton(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((candidate) => candidate.text().trim() === label)

  if (!button) {
    throw new Error(`Button not found: ${label}`)
  }

  return button
}

describe('ImportExportView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows backup capacity limits and a separate records-only export option', async () => {
    const wrapper = mountView()
    const limits = wrapper.get('[data-export-limits]').text()

    expect(limits).toContain('30 MiB')
    expect(limits).toContain('2000')
    expect(limits).toContain('20 MiB')
    expect(limits).toContain('1 MiB')
    expect(limits).toContain('500')
    expect(limits).toContain('1000')
    expect(limits).toContain('8000')
    expect(limits).toContain('不会静默截断')
    expect(limits).toContain('不会在完整备份中省略托管图标')
    expect(getButton(wrapper, '下载备份')).toBeTruthy()
    expect(getButton(wrapper, '导出纯记录（不含托管图标）')).toBeTruthy()
  })

  it('downloads a records-only export without managed icons', async () => {
    const click = vi.fn<() => void>()
    const revokeObjectURL = vi.fn<(url: string) => void>()
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:records')
    const createElement = document.createElement.bind(document)
    const link = { href: '', download: '', click }
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      jsonResponse({
        format: 'dockmark-navigation-export',
        source: 'dockmark',
        appVersion: '0.1.0-test',
        schemaVersion: 1,
        generatedAt: timestamp,
        categories: [],
        tags: [],
        items: [],
      }),
    )

    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('URL', {
      createObjectURL,
      revokeObjectURL,
    })
    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      if (tagName === 'a') {
        return link as unknown as HTMLAnchorElement
      }

      return createElement(tagName)
    })

    const wrapper = mountView()

    await getButton(wrapper, '导出纯记录（不含托管图标）').trigger('click')

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/import-export/export?includeAssets=false',
        expect.objectContaining({
          headers: expect.objectContaining({ 'content-type': 'application/json' }),
        }),
      )
      expect(click).toHaveBeenCalled()
      expect(link.download).toBe(`dockmark-records-export-${timestamp.slice(0, 10)}.json`)
      expect(wrapper.text()).toContain('纯记录导出文件已准备下载（不含托管图标）')
    })
  })

  it('shows explicit over-limit export errors and suggests records-only export without downloading', async () => {
    const click = vi.fn<() => void>()
    const createElement = document.createElement.bind(document)
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: {
              code: 'validation_failed',
              message: '托管图标总量超过 20 MiB，请减少图标后再导出',
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      if (tagName === 'a') {
        return { href: '', download: '', click } as unknown as HTMLAnchorElement
      }

      return createElement(tagName)
    })

    const wrapper = mountView()

    await getButton(wrapper, '下载备份').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('托管图标总量超过 20 MiB，请减少图标后再导出')
      expect(wrapper.text()).toContain('导出纯记录（不含托管图标）')
    })
    expect(click).not.toHaveBeenCalled()
  })

  it.each([0, 2001])('downloads all %i items and warns for oversized exports', async (count) => {
    const click = vi.fn<() => void>()
    const revokeObjectURL = vi.fn<(url: string) => void>()
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:export')
    const createElement = document.createElement.bind(document)
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      jsonResponse({
        format: 'dockmark-navigation-export',
        source: 'dockmark',
        appVersion: '0.1.0-test',
        schemaVersion: 1,
        generatedAt: timestamp,
        categories: [],
        tags: [],
        items: Array.from({ length: count }, () => ({ endpoints: [] })),
      }),
    )

    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('URL', {
      createObjectURL,
      revokeObjectURL,
    })
    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      if (tagName === 'a') {
        return {
          href: '',
          download: '',
          click,
        } as unknown as HTMLAnchorElement
      }

      return createElement(tagName)
    })

    const wrapper = mountView()

    await getButton(wrapper, '下载备份').trigger('click')

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/import-export/export',
        expect.objectContaining({
          headers: expect.objectContaining({ 'content-type': 'application/json' }),
        }),
      )
      expect(click).toHaveBeenCalled()
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:export')
      expect(wrapper.text()).toContain(count ? '无法直接恢复。请保留原文件' : '导出文件已准备下载')
    })
  })

  it('reads a JSON file dropped onto the upload area', async () => {
    const wrapper = mountView()
    const dropzone = wrapper.get('[data-import-dropzone]')

    await dropzone.trigger('drop', {
      dataTransfer: { files: [createFile('{"schemaVersion":1}')] },
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('已选择：dockmark.json')
      expect(wrapper.find('[data-import-dropzone]').text()).toContain('重新选择 JSON 文件')
    })
  })

  it('shows preview validation errors without enabling import', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      jsonResponse({
        ok: false,
        mode: 'additive',
        summary: { categories: 0, tags: 0, items: 0, endpoints: 0 },
        issues: [
          {
            severity: 'error',
            kind: 'validation',
            entityType: 'document',
            message: 'schemaVersion must be 1',
          },
        ],
        errors: ['schemaVersion must be 1'],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')

    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":999}')],
      configurable: true,
    })
    await input.trigger('change')

    await getButton(wrapper, '预检').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('预检未通过')
      expect(wrapper.text()).toContain('schemaVersion must be 1')
    })
    expect(wrapper.findAll('button').some((button) => button.text().trim() === '确认导入')).toBe(
      false,
    )
  })

  it('requires explicit confirmation for replace-all imports', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      jsonResponse({
        ok: true,
        mode: 'replaceAll',
        summary: { categories: 1, tags: 1, items: 1, endpoints: 1 },
        currentSummary: { categories: 2, tags: 3, items: 4, endpoints: 5 },
        issues: [],
        errors: [],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    await wrapper.get('input[type="radio"][value="replaceAll"]').setValue()

    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":1}')],
      configurable: true,
    })
    await input.trigger('change')
    await getButton(wrapper, '预检').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('预检通过')
      expect(wrapper.text()).toContain('当前数据：2 个分类，3 个标签，4 个服务，5 个地址')
    })

    expect(getButton(wrapper, '确认导入').attributes('disabled')).toBeDefined()

    await wrapper.find('input[type="text"]').setValue('替换全部')
    expect(getButton(wrapper, '确认导入').attributes('disabled')).toBeUndefined()
  })

  it('imports after a successful preview and shows feedback', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() =>
        jsonResponse({
          ok: true,
          mode: 'additive',
          summary: { categories: 1, tags: 1, items: 1, endpoints: 2 },
          details: {
            importable: {
              categories: [{ id: 'cat_media', name: 'Media' }],
              tags: [{ id: 'tag_photo', name: 'Photo' }],
              items: [{ id: 'item_immich', name: 'Immich' }],
            },
            skipped: { categories: [], tags: [], items: [] },
          },
          issues: [],
          errors: [],
        }),
      )
      .mockImplementationOnce(() =>
        jsonResponse({
          imported: { categories: 1, tags: 1, items: 1, endpoints: 2 },
          details: {
            importable: {
              categories: [{ id: 'cat_media', name: 'Media' }],
              tags: [{ id: 'tag_photo', name: 'Photo' }],
              items: [{ id: 'item_immich', name: 'Immich' }],
            },
            skipped: { categories: [], tags: [], items: [] },
          },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":1}')],
      configurable: true,
    })
    await input.trigger('change')
    await getButton(wrapper, '预检').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('预检通过')
    })

    await getButton(wrapper, '确认导入').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('导入完成：1 个服务，2 个地址')
      expect(wrapper.text()).toContain('导入结果')
      expect(wrapper.text()).toContain('Immich')
      expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/import-export/import',
        expect.objectContaining({ method: 'POST' }),
      )
    })
  })

  it('groups conflicts and continues with skip-conflicts import', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() =>
        jsonResponse({
          ok: false,
          mode: 'additive',
          summary: { categories: 2, tags: 2, items: 2, endpoints: 2 },
          issues: [
            {
              severity: 'error',
              kind: 'conflict',
              entityType: 'category',
              entityId: 'cat_media',
              entityName: 'Media',
              field: 'slug',
              value: 'media',
              message: '分类 slug 已存在：Media (media)',
            },
            {
              severity: 'error',
              kind: 'conflict',
              entityType: 'item',
              entityId: 'item_immich',
              entityName: 'Immich',
              field: 'id',
              value: 'item_immich',
              message: '服务 ID 已存在：Immich (item_immich)',
            },
          ],
          errors: ['分类 slug 已存在：Media (media)', '服务 ID 已存在：Immich (item_immich)'],
        }),
      )
      .mockImplementationOnce(() =>
        jsonResponse({
          ok: true,
          mode: 'additiveSkipConflicts',
          summary: { categories: 2, tags: 2, items: 2, endpoints: 2 },
          importable: { categories: 1, tags: 1, items: 1, endpoints: 1 },
          skipped: { categories: 1, tags: 1, items: 1, endpoints: 1 },
          details: {
            importable: {
              categories: [{ id: 'cat_books', name: 'Books' }],
              tags: [{ id: 'tag_reading', name: 'Reading' }],
              items: [{ id: 'item_calibre', name: 'Calibre' }],
            },
            skipped: {
              categories: [{ id: 'cat_media', name: 'Media', reason: '冲突或依赖冲突' }],
              tags: [{ id: 'tag_photo', name: 'Photo', reason: '冲突' }],
              items: [{ id: 'item_immich', name: 'Immich', reason: '冲突或依赖冲突' }],
            },
          },
          issues: [
            {
              severity: 'warning',
              kind: 'conflict',
              entityType: 'category',
              entityId: 'cat_media',
              entityName: 'Media',
              field: 'slug',
              value: 'media',
              message: '分类 slug 已存在：Media (media)',
            },
          ],
          errors: [],
        }),
      )
      .mockImplementationOnce(() =>
        jsonResponse({
          imported: { categories: 1, tags: 1, items: 1, endpoints: 1 },
          details: {
            importable: {
              categories: [{ id: 'cat_books', name: 'Books' }],
              tags: [{ id: 'tag_reading', name: 'Reading' }],
              items: [{ id: 'item_calibre', name: 'Calibre' }],
            },
            skipped: {
              categories: [{ id: 'cat_media', name: 'Media', reason: '冲突或依赖冲突' }],
              tags: [{ id: 'tag_photo', name: 'Photo', reason: '冲突' }],
              items: [{ id: 'item_immich', name: 'Immich', reason: '冲突或依赖冲突' }],
            },
          },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":1}')],
      configurable: true,
    })
    await input.trigger('change')
    await getButton(wrapper, '预检').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('分类冲突')
      expect(wrapper.text()).toContain('服务冲突')
      expect(wrapper.text()).toContain('分类 slug 已存在：Media (media)')
      expect(wrapper.text()).toContain('跳过冲突并导入')
    })

    await getButton(wrapper, '跳过冲突并导入').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('跳过冲突导入')
      expect(wrapper.text()).toContain('可导入')
      expect(wrapper.text()).toContain('将跳过')
      expect(wrapper.text()).toContain('Calibre')
      expect(wrapper.text()).toContain('Immich')
    })

    await getButton(wrapper, '确认导入').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('导入完成：1 个服务，1 个地址')
      expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/import-export/import',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('additiveSkipConflicts'),
        }),
      )
    })
  })

  it('allows skip-conflicts import when conflicts include non-blocking warnings', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      jsonResponse({
        ok: false,
        mode: 'additive',
        summary: { categories: 1, tags: 0, items: 1, endpoints: 1 },
        issues: [
          {
            severity: 'error',
            kind: 'conflict',
            entityType: 'item',
            entityId: 'item_immich',
            entityName: 'Immich',
            field: 'id',
            value: 'item_immich',
            message: '服务 ID 已存在：Immich (item_immich)',
          },
          {
            severity: 'warning',
            kind: 'secret',
            entityType: 'item',
            entityId: 'item_immich',
            entityName: 'Immich',
            field: 'credentialHint',
            message: '服务 Immich 的凭据提示可能包含敏感内容',
          },
        ],
        errors: ['服务 ID 已存在：Immich (item_immich)'],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":1}')],
      configurable: true,
    })
    await input.trigger('change')
    await getButton(wrapper, '预检').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('服务 ID 已存在：Immich (item_immich)')
      expect(wrapper.text()).toContain('服务 Immich 的凭据提示可能包含敏感内容')
      expect(wrapper.text()).toContain('跳过冲突并导入')
    })
  })

  it('ignores a preview response that finishes after another file is selected', async () => {
    let resolvePreview!: (response: Response) => void
    const pendingPreview = new Promise<Response>((resolve) => {
      resolvePreview = resolve
    })
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() => pendingPreview)
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"marker":"A"}')],
      configurable: true,
    })
    await input.trigger('change')
    await vi.waitFor(() => expect(wrapper.text()).toContain('已选择：dockmark.json'))
    await getButton(wrapper, '预检').trigger('click')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await wrapper.get('[data-import-dropzone]').trigger('drop', {
      dataTransfer: { files: [createFile('{"marker":"B"}')] },
    })
    await flushPromises()
    resolvePreview(
      new Response(
        JSON.stringify({
          ok: true,
          mode: 'additive',
          summary: { categories: 1, tags: 0, items: 1, endpoints: 0 },
          issues: [],
          errors: [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    await flushPromises()

    expect(wrapper.text()).not.toContain('预检通过')
    expect(wrapper.findAll('button').some((button) => button.text().trim() === '确认导入')).toBe(
      false,
    )
  })

  it('clears a preview when the import mode changes', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() =>
      jsonResponse({
        ok: true,
        mode: 'additive',
        summary: { categories: 1, tags: 0, items: 1, endpoints: 0 },
        issues: [],
        errors: [],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":1}')],
      configurable: true,
    })
    await input.trigger('change')
    await getButton(wrapper, '预检').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('预检通过'))

    await wrapper.get('input[type="radio"][value="additiveSkipConflicts"]').setValue()

    expect(wrapper.text()).not.toContain('预检通过')
    expect(wrapper.findAll('button').some((button) => button.text().trim() === '确认导入')).toBe(
      false,
    )
  })

  it('clears the native file input after reading a file', async () => {
    const wrapper = mountView()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [createFile('{"schemaVersion":1}')],
      configurable: true,
    })
    let currentValue = 'C:\\fakepath\\dockmark.json'
    const setValue = vi.fn<(next: string) => void>((next) => {
      currentValue = next
    })
    Object.defineProperty(input.element, 'value', {
      configurable: true,
      get: () => currentValue,
      set: setValue,
    })

    await input.trigger('change')
    await vi.waitFor(() => expect(wrapper.text()).toContain('已选择：dockmark.json'))

    expect(setValue).toHaveBeenCalledWith('')
    expect(currentValue).toBe('')
  })
})
