<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'

import { useModalIsolation } from '../composables/modalIsolation'
import AppButton from './AppButton.vue'
import AppIcon from './AppIcon.vue'
import AppIconButton from './AppIconButton.vue'

const props = withDefaults(
  defineProps<{
    title: string
    backTo: string
    dirty?: boolean
    saving?: boolean
  }>(),
  { dirty: false, saving: false },
)

type CloseEditor = (target?: RouteLocationRaw, force?: boolean) => void

defineSlots<{
  default(props: { close: CloseEditor }): unknown
  actions?(props: { close: CloseEditor }): unknown
}>()

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const router = useRouter()
const editorRoot = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
const confirmDialog = ref<HTMLElement | null>(null)
const previouslyFocused = ref<Element | null>(null)
const closeTrigger = ref<HTMLElement | null>(null)
const isVisible = ref(true)
const isClosing = ref(false)
const isConfirmingClose = ref(false)
const isDesktopLayout = ref(isDesktopEditor())
useModalIsolation(() => true, editorRoot)

let mediaQuery: MediaQueryList | null = null
let originalBodyOverflow = ''
let isBodyLocked = false
let allowNavigation = false
let removeNavigationGuard: (() => void) | null = null
let removeNavigationTracker: (() => void) | null = null
let removePendingAfterEach: (() => void) | null = null
let committedHistoryPosition: number | null = null
let navHistoryDelta = 0
let pendingTarget: RouteLocationRaw = props.backTo
let confirmTarget: RouteLocationRaw = props.backTo
let confirmHistoryDelta = 0
let closeFallbackTimer: number | null = null

function getDesktopMediaQuery() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null
  }

  return window.matchMedia('(min-width: 768px)')
}

function isDesktopEditor() {
  if (typeof window === 'undefined') {
    return false
  }

  return getDesktopMediaQuery()?.matches ?? window.innerWidth >= 768
}

function handleMediaChange(event: MediaQueryListEvent) {
  isDesktopLayout.value = event.matches
  syncBodyScrollLock()
}

function clearCloseFallback() {
  if (closeFallbackTimer !== null) {
    window.clearTimeout(closeFallbackTimer)
    closeFallbackTimer = null
  }
}

function getFocusable(container: HTMLElement | null) {
  if (!container) {
    return []
  }

  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.closest('[inert]') &&
      element.tabIndex >= 0,
  )
}

function focusDialog() {
  const focusable = getFocusable(dialog.value)
  ;(focusable[0] ?? dialog.value)?.focus()
}

function trapFocus(event: KeyboardEvent, container: HTMLElement | null) {
  if (event.key !== 'Tab') {
    return
  }

  const focusable = getFocusable(container)

  if (focusable.length === 0) {
    event.preventDefault()
    container?.focus()
    return
  }

  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const active = document.activeElement
  const isOutside = !container || active === container || !container.contains(active)

  if (event.shiftKey) {
    if (isOutside || active === first) {
      event.preventDefault()
      last.focus()
    }
    return
  }

  if (isOutside || active === last) {
    event.preventDefault()
    first.focus()
  }
}

function readHistoryPosition() {
  if (typeof window === 'undefined') {
    return null
  }

  const state = window.history.state as { position?: unknown } | null

  return typeof state?.position === 'number' && Number.isFinite(state.position)
    ? state.position
    : null
}

async function navigateTo(target: RouteLocationRaw, historyDelta = 0): Promise<unknown> {
  allowNavigation = true

  if (historyDelta !== 0) {
    return await new Promise<unknown>((resolve) => {
      let settled = false
      let fallbackTimer: number | null = null

      const finish = (failure?: unknown) => {
        if (settled) {
          return
        }

        settled = true
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer)
        }
        removePendingAfterEach?.()
        removePendingAfterEach = null
        allowNavigation = false
        resolve(failure)
      }

      removePendingAfterEach?.()
      removePendingAfterEach = router.afterEach((_to, _from, failure) => finish(failure))
      fallbackTimer = window.setTimeout(
        () => finish(new Error('editor close navigation timeout')),
        1500,
      )

      try {
        router.go(historyDelta)
      } catch {
        finish()
      }
    })
  }

  try {
    return await router.push(target)
  } finally {
    allowNavigation = false
  }
}

function performClose(target: RouteLocationRaw = props.backTo, historyDelta = 0) {
  if (isClosing.value) {
    return
  }

  pendingTarget = target
  navHistoryDelta = historyDelta

  if (!isDesktopLayout.value) {
    void navigateTo(target, historyDelta)
    return
  }

  isClosing.value = true
  isVisible.value = false
  closeFallbackTimer = window.setTimeout(() => {
    void finishClose()
  }, 260)
}

function close(target: RouteLocationRaw = props.backTo, force = false, historyDelta = 0) {
  if (isClosing.value || isConfirmingClose.value) {
    return
  }

  if (props.saving && !force) {
    return
  }

  if (props.dirty && !force) {
    confirmTarget = target
    confirmHistoryDelta = historyDelta
    const active = document.activeElement
    closeTrigger.value = active instanceof HTMLElement ? active : null
    isConfirmingClose.value = true
    void nextTick(() => {
      const cancel = confirmDialog.value?.querySelector<HTMLElement>('[data-confirm-cancel]')
      ;(cancel ?? confirmDialog.value)?.focus()
    })
    return
  }

  performClose(target, historyDelta)
}

function cancelCloseConfirm() {
  if (!isConfirmingClose.value) {
    return
  }

  isConfirmingClose.value = false
  confirmHistoryDelta = 0
  const trigger = closeTrigger.value
  closeTrigger.value = null

  void nextTick(() => {
    if (trigger?.isConnected) {
      trigger.focus()
      return
    }

    if (isDesktopEditor()) {
      focusDialog()
    }
  })
}

function confirmClose() {
  if (!isConfirmingClose.value || props.saving) {
    return
  }

  const target = confirmTarget
  const historyDelta = confirmHistoryDelta
  isConfirmingClose.value = false
  confirmHistoryDelta = 0
  closeTrigger.value = null
  performClose(target, historyDelta)
}

async function finishClose() {
  if (!isClosing.value) {
    return
  }

  isClosing.value = false
  clearCloseFallback()
  const failure = await navigateTo(pendingTarget, navHistoryDelta)
  navHistoryDelta = 0

  if (failure) {
    isVisible.value = true
  }
}

function lockBodyScroll() {
  if (typeof document === 'undefined' || isBodyLocked || !isDesktopEditor()) {
    return
  }

  originalBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  isBodyLocked = true
}

function unlockBodyScroll() {
  if (typeof document === 'undefined' || !isBodyLocked) {
    return
  }

  document.body.style.overflow = originalBodyOverflow
  isBodyLocked = false
}

function syncBodyScrollLock() {
  if (isDesktopLayout.value) {
    lockBodyScroll()
  } else {
    unlockBodyScroll()
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (isConfirmingClose.value) {
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelCloseConfirm()
      return
    }

    trapFocus(event, confirmDialog.value)
    return
  }

  if (!isDesktopEditor() || !isVisible.value) {
    return
  }

  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }

  trapFocus(event, dialog.value)
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (isClosing.value || (!props.dirty && !props.saving)) {
    return
  }

  event.preventDefault()
  event.returnValue = ''
}

function registerNavigationGuard() {
  removeNavigationGuard?.()
  removeNavigationTracker?.()
  committedHistoryPosition = readHistoryPosition()
  removeNavigationGuard = router.beforeEach((to) => {
    if (allowNavigation || isClosing.value) {
      return true
    }

    if (props.saving) {
      return false
    }

    if (!props.dirty) {
      return true
    }

    const historyPosition = readHistoryPosition()
    const historyDelta =
      committedHistoryPosition !== null && historyPosition !== null
        ? historyPosition - committedHistoryPosition
        : 0

    close(to.fullPath, false, historyDelta)
    return false
  })
  removeNavigationTracker = router.afterEach((_to, _from, failure) => {
    if (!failure) {
      committedHistoryPosition = readHistoryPosition()
    }
  })
}

onMounted(async () => {
  previouslyFocused.value = document.activeElement
  mediaQuery = getDesktopMediaQuery()
  mediaQuery?.addEventListener('change', handleMediaChange)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('beforeunload', handleBeforeUnload)
  registerNavigationGuard()
  syncBodyScrollLock()

  await nextTick()
  focusDialog()
})

onBeforeUnmount(() => {
  clearCloseFallback()
  removePendingAfterEach?.()
  removePendingAfterEach = null
  removeNavigationGuard?.()
  removeNavigationGuard = null
  removeNavigationTracker?.()
  removeNavigationTracker = null
  mediaQuery?.removeEventListener('change', handleMediaChange)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('beforeunload', handleBeforeUnload)
  unlockBodyScroll()

  if (previouslyFocused.value instanceof HTMLElement) {
    previouslyFocused.value.focus()
  }
})
</script>

<template>
  <div ref="editorRoot">
    <div
      v-if="!isDesktopLayout"
      :aria-hidden="isConfirmingClose ? 'true' : undefined"
      :inert="isConfirmingClose ? 'true' : undefined"
    >
      <div class="mb-4 flex items-center gap-3">
        <button
          class="inline-flex min-h-10 items-center gap-1 rounded-[var(--dm-radius-control)] px-2 text-sm font-medium text-[var(--dm-text-muted)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
          :disabled="saving"
          type="button"
          @click="close()"
        >
          <AppIcon class="h-4 w-4" name="arrow-left" />
          返回
        </button>
        <h1
          class="min-w-0 flex-1 truncate text-center text-base font-semibold tracking-tight text-[var(--dm-text)]"
        >
          {{ title }}
        </h1>
        <span class="w-14 shrink-0" aria-hidden="true"></span>
      </div>
      <slot :close="close" />
      <div
        v-if="$slots.actions"
        class="sticky bottom-0 z-10 -mx-[var(--dm-page-x)] mt-4 border-t border-[var(--dm-border)] bg-[var(--dm-surface-elevated)]/95 px-[var(--dm-page-x)] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl"
      >
        <slot name="actions" :close="close" />
      </div>
    </div>

    <div
      v-else
      :aria-hidden="isConfirmingClose ? 'true' : undefined"
      :inert="isConfirmingClose ? 'true' : undefined"
    >
      <Transition appear name="dm-fade">
        <button
          v-if="isVisible"
          class="fixed inset-0 z-30 cursor-default bg-[var(--dm-overlay)] backdrop-blur-[2px]"
          :disabled="saving"
          type="button"
          aria-label="关闭编辑器"
          @click="close()"
        ></button>
      </Transition>
      <div class="pointer-events-none fixed inset-0 z-40 grid place-items-center p-6">
        <Transition appear name="dm-panel" @after-leave="finishClose">
          <section
            v-if="isVisible"
            ref="dialog"
            class="pointer-events-auto flex max-h-[calc(100dvh-4rem)] w-[min(780px,calc(100vw-3rem))] flex-col overflow-hidden rounded-[calc(var(--dm-radius-surface)+2px)] border border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] shadow-[var(--dm-shadow-elevated)]"
            role="dialog"
            aria-modal="true"
            :aria-label="title"
            tabindex="-1"
          >
            <div
              class="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] px-6 py-4"
            >
              <h1 class="truncate text-lg font-semibold tracking-tight text-[var(--dm-text)]">
                {{ title }}
              </h1>
              <AppIconButton :disabled="saving" label="关闭" type="button" @click="close()">
                <AppIcon class="h-5 w-5" name="close" />
              </AppIconButton>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto p-6">
              <slot :close="close" />
            </div>
            <div
              v-if="$slots.actions"
              class="shrink-0 border-t border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] px-6 py-4"
            >
              <slot name="actions" :close="close" />
            </div>
          </section>
        </Transition>
      </div>
    </div>

    <Transition name="dm-fade">
      <div v-if="isConfirmingClose" class="fixed inset-0 z-50 grid place-items-center p-4">
        <button
          class="absolute inset-0 cursor-default bg-[var(--dm-overlay)] backdrop-blur-[2px]"
          type="button"
          aria-label="继续编辑"
          @click="cancelCloseConfirm"
        ></button>
        <section
          ref="confirmDialog"
          class="relative z-10 w-[min(24rem,calc(100vw-2rem))] rounded-[calc(var(--dm-radius-surface)+2px)] border border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] p-5 shadow-[var(--dm-shadow-elevated)]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="editor-unsaved-title"
          aria-describedby="editor-unsaved-description"
          tabindex="-1"
        >
          <div class="flex items-start gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--dm-warning-soft)] text-[var(--dm-warning-text)]"
            >
              <AppIcon class="h-5 w-5" name="alert" />
            </span>
            <div class="min-w-0">
              <h2
                id="editor-unsaved-title"
                class="text-base font-semibold tracking-tight text-[var(--dm-text)]"
              >
                放弃未保存的修改？
              </h2>
              <p
                id="editor-unsaved-description"
                class="mt-1 text-sm leading-6 text-[var(--dm-text-muted)]"
              >
                离开后，当前编辑内容将丢失。
              </p>
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <AppButton data-confirm-cancel tone="ghost" type="button" @click="cancelCloseConfirm">
              继续编辑
            </AppButton>
            <AppButton tone="danger" type="button" @click="confirmClose">放弃并离开</AppButton>
          </div>
        </section>
      </div>
    </Transition>
  </div>
</template>
