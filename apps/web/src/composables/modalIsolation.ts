import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue'

interface InertLock {
  count: number
  hadInert: boolean
  inertValue: string | null
  hadAriaHidden: boolean
  ariaHiddenValue: string | null
}

const locks = new WeakMap<Element, InertLock>()
const IGNORED_SIBLING_SELECTOR =
  'script, style, link, template, [data-app-toast-layer], [data-modal-isolation-ignore]'

function lockElement(element: Element) {
  const existing = locks.get(element)

  if (existing) {
    existing.count += 1
    return
  }

  locks.set(element, {
    count: 1,
    hadInert: element.hasAttribute('inert'),
    inertValue: element.getAttribute('inert'),
    hadAriaHidden: element.hasAttribute('aria-hidden'),
    ariaHiddenValue: element.getAttribute('aria-hidden'),
  })
  element.setAttribute('inert', '')
  element.setAttribute('aria-hidden', 'true')
}

function unlockElement(element: Element) {
  const lock = locks.get(element)

  if (!lock) {
    return
  }

  lock.count -= 1

  if (lock.count > 0) {
    return
  }

  locks.delete(element)

  if (lock.hadInert) {
    element.setAttribute('inert', lock.inertValue ?? '')
  } else {
    element.removeAttribute('inert')
  }

  if (lock.hadAriaHidden) {
    element.setAttribute('aria-hidden', lock.ariaHiddenValue ?? '')
  } else {
    element.removeAttribute('aria-hidden')
  }
}

/**
 * Isolates the modal root by making every sibling along its ancestor chain
 * inert and hidden from assistive technologies until release is called.
 */
export function isolateModalRoot(root: HTMLElement | null): () => void {
  if (!root || typeof document === 'undefined') {
    return () => {}
  }

  const locked: Element[] = []
  let current: Element | null = root

  while (current && current !== document.body) {
    const parent: Element | null = current.parentElement

    if (!parent) {
      break
    }

    for (const sibling of Array.from(parent.children) as Element[]) {
      if (sibling === current || sibling.matches(IGNORED_SIBLING_SELECTOR)) {
        continue
      }

      lockElement(sibling)
      locked.push(sibling)
    }

    current = parent
  }

  let released = false

  return () => {
    if (released) {
      return
    }

    released = true

    for (const element of locked.reverse()) {
      unlockElement(element)
    }
  }
}

export function useModalIsolation(active: () => boolean, root: Ref<HTMLElement | null>) {
  let release: (() => void) | null = null
  let lockedRoot: HTMLElement | null = null

  function releaseLock() {
    release?.()
    release = null
    lockedRoot = null
  }

  function sync() {
    const element = root.value

    if (!active() || !element) {
      releaseLock()
      return
    }

    if (release && lockedRoot === element) {
      return
    }

    releaseLock()
    lockedRoot = element
    release = isolateModalRoot(element)
  }

  watch([active, root], sync, { flush: 'post' })
  onMounted(sync)
  onBeforeUnmount(releaseLock)
}
