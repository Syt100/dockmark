import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyTextToClipboard } from './clipboard'

describe('copyTextToClipboard', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
    Reflect.deleteProperty(document, 'execCommand')
  })

  it('writes text with the Clipboard API when available', async () => {
    const writeText = vi.fn<(data: string) => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    await expect(copyTextToClipboard('https://example.test')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('https://example.test')
  })

  it('falls back to execCommand when the Clipboard API is rejected', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi
          .fn<(data: string) => Promise<void>>()
          .mockRejectedValue(new Error('Permission denied')),
      },
    })
    const execCommand = vi.fn<(command: string) => boolean>().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    })

    await expect(copyTextToClipboard('http://192.168.1.10:8123')).resolves.toBe(true)
    expect(execCommand).toHaveBeenCalledWith('copy')
  })

  it('returns false for empty text and when copying is unavailable', async () => {
    await expect(copyTextToClipboard('')).resolves.toBe(false)
    await expect(copyTextToClipboard('http://192.168.1.10:8123')).resolves.toBe(false)
  })
})
