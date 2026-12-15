import { afterEach, describe, expect, it } from 'vitest'

import { isolateModalRoot } from './modalIsolation'

describe('isolateModalRoot', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('isolates background siblings along the ancestor chain and restores them on release', () => {
    document.body.innerHTML = `
      <div id="app">
        <div id="view-root">
          <div id="background"></div>
          <div id="modal-root">
            <div id="toast-layer" data-app-toast-layer></div>
          </div>
        </div>
      </div>
      <div id="app-toast" data-app-toast-layer></div>
    `
    const background = document.getElementById('background')!
    const appToast = document.getElementById('app-toast')!
    const modalRoot = document.getElementById('modal-root')!

    const release = isolateModalRoot(modalRoot)

    expect(background.hasAttribute('inert')).toBe(true)
    expect(background.getAttribute('aria-hidden')).toBe('true')
    expect(appToast.hasAttribute('inert')).toBe(false)
    expect(appToast.hasAttribute('aria-hidden')).toBe(false)
    expect(document.getElementById('app')!.hasAttribute('inert')).toBe(false)

    release()

    expect(background.hasAttribute('inert')).toBe(false)
    expect(background.hasAttribute('aria-hidden')).toBe(false)
  })

  it('restores pre-existing inert and aria-hidden values after overlapping locks are released', () => {
    document.body.innerHTML = `
      <div id="background" inert="existing" aria-hidden="false"></div>
      <div id="first-modal"></div>
      <div id="second-modal"></div>
    `
    const background = document.getElementById('background')!
    const firstModal = document.getElementById('first-modal')!
    const secondModal = document.getElementById('second-modal')!

    const releaseFirst = isolateModalRoot(secondModal)
    expect(background.getAttribute('inert')).toBe('')
    expect(background.getAttribute('aria-hidden')).toBe('true')

    const releaseSecond = isolateModalRoot(firstModal)
    expect(background.getAttribute('inert')).toBe('')
    expect(background.getAttribute('aria-hidden')).toBe('true')

    releaseFirst()
    expect(background.getAttribute('inert')).toBe('')
    expect(background.getAttribute('aria-hidden')).toBe('true')

    releaseSecond()
    expect(background.getAttribute('inert')).toBe('existing')
    expect(background.getAttribute('aria-hidden')).toBe('false')
  })
})
