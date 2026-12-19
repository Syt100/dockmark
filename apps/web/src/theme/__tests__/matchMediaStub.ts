import { vi } from 'vitest'

import { darkSchemeQuery } from '../index'

export type ChangeListener = (event: MediaQueryListEvent) => void

export interface MatchMediaStub {
  query: MediaQueryList
  matchMedia: ReturnType<typeof vi.fn<typeof window.matchMedia>>
  changeListeners: Set<ChangeListener>
  legacyListeners: Set<ChangeListener>
  addEventListener: ReturnType<typeof vi.fn>
  removeEventListener: ReturnType<typeof vi.fn>
  addListener: ReturnType<typeof vi.fn>
  removeListener: ReturnType<typeof vi.fn>
  setMatches: (matches: boolean) => void
}

/**
 * Installs a controllable `window.matchMedia` stub for the dark color scheme
 * query using `vi.stubGlobal`, so tests restore the original global with
 * `vi.unstubAllGlobals()`.
 */
export function stubMatchMedia(
  matches: boolean,
  options: { legacyOnly?: boolean } = {},
): MatchMediaStub {
  let currentMatches = matches
  const changeListeners = new Set<ChangeListener>()
  const legacyListeners = new Set<ChangeListener>()

  const addEventListener = vi.fn<
    (event: string, listener: EventListenerOrEventListenerObject) => void
  >((event, listener) => {
    if (event === 'change' && typeof listener === 'function') {
      changeListeners.add(listener as ChangeListener)
    }
  })
  const removeEventListener = vi.fn<
    (event: string, listener: EventListenerOrEventListenerObject) => void
  >((event, listener) => {
    if (event === 'change' && typeof listener === 'function') {
      changeListeners.delete(listener as ChangeListener)
    }
  })
  const addListener = vi.fn<(listener: ChangeListener) => void>((listener) => {
    legacyListeners.add(listener)
  })
  const removeListener = vi.fn<(listener: ChangeListener) => void>((listener) => {
    legacyListeners.delete(listener)
  })
  const query = {
    get matches() {
      return currentMatches
    },
    media: darkSchemeQuery,
    onchange: null,
    addEventListener: options.legacyOnly ? undefined : addEventListener,
    removeEventListener: options.legacyOnly ? undefined : removeEventListener,
    addListener,
    removeListener,
    dispatchEvent: vi.fn<() => boolean>(() => true),
  } as unknown as MediaQueryList

  const matchMedia = vi.fn<typeof window.matchMedia>().mockReturnValue(query)
  vi.stubGlobal('matchMedia', matchMedia)

  return {
    query,
    matchMedia,
    changeListeners,
    legacyListeners,
    addEventListener,
    removeEventListener,
    addListener,
    removeListener,
    setMatches(nextMatches: boolean) {
      currentMatches = nextMatches
      const event = { matches: nextMatches, media: darkSchemeQuery } as MediaQueryListEvent
      for (const listener of changeListeners) {
        listener(event)
      }
      for (const listener of legacyListeners) {
        listener(event)
      }
    },
  }
}
