import { describe, expect, it, vi } from 'vitest'

import indexHtml from '../../index.html?raw'

interface BootstrapOptions {
  stored?: string | null
  systemDark?: boolean
  throwOnStorage?: boolean
}

function extractBootstrapScript(): string {
  const match = indexHtml.match(/<script>\s*([\s\S]*?)<\/script>/)
  if (!match?.[1]) {
    throw new Error('Inline theme bootstrap script not found in index.html')
  }

  return match[1]
}

function runBootstrap(options: BootstrapOptions) {
  const toggled: Array<[string, boolean | undefined]> = []
  const setItem = vi.fn<() => void>(() => {
    if (options.throwOnStorage) {
      throw new Error('blocked')
    }
  })
  const localStorage = {
    getItem: vi.fn<() => string | null>(() => {
      if (options.throwOnStorage) {
        throw new Error('blocked')
      }

      return options.stored ?? null
    }),
    setItem,
  }
  const matchMedia = vi.fn<() => { matches: boolean }>(() => ({
    matches: options.systemDark ?? false,
  }))
  const windowObject = {
    localStorage,
    matchMedia: options.systemDark === undefined ? undefined : matchMedia,
  }
  const documentObject = {
    documentElement: {
      classList: {
        toggle: (token: string, force?: boolean) => {
          toggled.push([token, force])
        },
      },
    },
  }

  const run = new Function('window', 'document', extractBootstrapScript())
  run(windowObject, documentObject)

  return { toggled, setItem, localStorage }
}

describe('theme first-paint bootstrap', () => {
  it('runs in the head before the application module script', () => {
    const bootstrapIndex = indexHtml.indexOf('dockmark-theme')
    const moduleScriptIndex = indexHtml.indexOf('<script type="module"')

    expect(bootstrapIndex).toBeGreaterThan(-1)
    expect(moduleScriptIndex).toBeGreaterThan(bootstrapIndex)
  })

  it('applies dark for a dark system without writing storage when nothing is stored', () => {
    const result = runBootstrap({ stored: null, systemDark: true })

    expect(result.toggled).toEqual([['dark', true]])
    expect(result.setItem).not.toHaveBeenCalled()
  })

  it('applies light for a light system without writing storage', () => {
    const result = runBootstrap({ stored: null, systemDark: false })

    expect(result.toggled).toEqual([['dark', false]])
    expect(result.setItem).not.toHaveBeenCalled()
  })

  it('lets an explicit stored preference override the system', () => {
    expect(runBootstrap({ stored: 'light', systemDark: true }).toggled).toEqual([['dark', false]])
    expect(runBootstrap({ stored: 'dark', systemDark: false }).toggled).toEqual([['dark', true]])
  })

  it('uses the system preference for the stored system value', () => {
    expect(runBootstrap({ stored: 'system', systemDark: true }).toggled).toEqual([['dark', true]])
    expect(runBootstrap({ stored: 'system', systemDark: false }).toggled).toEqual([['dark', false]])
  })

  it('falls back to the system for invalid stored values', () => {
    expect(runBootstrap({ stored: 'sepia', systemDark: true }).toggled).toEqual([['dark', true]])
  })

  it('does not fail when storage or matchMedia are unavailable', () => {
    const blocked = runBootstrap({ stored: 'dark', systemDark: true, throwOnStorage: true })
    expect(blocked.toggled).toEqual([['dark', true]])
    expect(blocked.setItem).not.toHaveBeenCalled()

    const noMedia = runBootstrap({ stored: null, systemDark: undefined })
    expect(noMedia.toggled).toEqual([['dark', false]])
  })
})
