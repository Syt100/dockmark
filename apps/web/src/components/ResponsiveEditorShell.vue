<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter, type RouteLocationRaw } from 'vue-router'

import AppIcon from './AppIcon.vue'
import AppIconButton from './AppIconButton.vue'

const props = defineProps<{
  title: string
  backTo: string
}>()

defineSlots<{
  default(props: { close: (target?: RouteLocationRaw) => void }): unknown
  actions?(props: { close: (target?: RouteLocationRaw) => void }): unknown
}>()

const router = useRouter()
const dialog = ref<HTMLElement | null>(null)
const previouslyFocused = ref<Element | null>(null)
const isVisible = ref(true)
const isClosing = ref(false)

let mediaQuery: MediaQueryList | null = null
let originalBodyOverflow = ''
let isBodyLocked = false
let pendingTarget: RouteLocationRaw = props.backTo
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

function clearCloseFallback() {
  if (closeFallbackTimer !== null) {
    window.clearTimeout(closeFallbackTimer)
    closeFallbackTimer = null
  }
}

function close(target: RouteLocationRaw = props.backTo) {
  if (isClosing.value) {
    return
  }

  if (!isDesktopEditor()) {
    void router.push(target)
    return
  }

  pendingTarget = target
  isClosing.value = true
  isVisible.value = false
  closeFallbackTimer = window.setTimeout(() => {
    void finishClose()
  }, 260)
}

async function finishClose() {
  if (!isClosing.value) {
    return
  }

  isClosing.value = false
  clearCloseFallback()
  const failure = await router.push(pendingTarget)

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
  if (isDesktopEditor()) {
    lockBodyScroll()
  } else {
    unlockBodyScroll()
  }
}

function focusDialog() {
  const focusable = dialog.value?.querySelector<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )

  ;(focusable ?? dialog.value)?.focus()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isDesktopEditor()) {
    event.preventDefault()
    close()
  }
}

onMounted(async () => {
  previouslyFocused.value = document.activeElement
  mediaQuery = getDesktopMediaQuery()
  mediaQuery?.addEventListener('change', syncBodyScrollLock)
  document.addEventListener('keydown', handleKeydown)
  syncBodyScrollLock()

  await nextTick()
  focusDialog()
})

onBeforeUnmount(() => {
  clearCloseFallback()
  mediaQuery?.removeEventListener('change', syncBodyScrollLock)
  document.removeEventListener('keydown', handleKeydown)
  unlockBodyScroll()

  if (previouslyFocused.value instanceof HTMLElement) {
    previouslyFocused.value.focus()
  }
})
</script>

<template>
  <div>
    <div class="md:hidden">
      <div class="mb-4 flex items-center gap-3">
        <RouterLink
          class="inline-flex min-h-10 items-center gap-1 rounded-[var(--dm-radius-control)] px-2 text-sm font-medium text-[var(--dm-text-muted)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
          :to="backTo"
        >
          <AppIcon class="h-4 w-4" name="arrow-left" />
          返回
        </RouterLink>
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

    <div class="hidden md:block">
      <Transition appear name="dm-fade">
        <button
          v-if="isVisible"
          class="fixed inset-0 z-30 cursor-default bg-[var(--dm-overlay)] backdrop-blur-[2px]"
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
              <AppIconButton label="关闭" type="button" @click="close()">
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
  </div>
</template>
