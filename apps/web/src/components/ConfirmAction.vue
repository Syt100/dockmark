<script setup lang="ts">
import { inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { routeLocationKey } from 'vue-router'

import { useModalIsolation } from '../composables/modalIsolation'
import AppButton from './AppButton.vue'
import AppIcon from './AppIcon.vue'

withDefaults(
  defineProps<{
    label?: string
    confirmLabel?: string
    cancelLabel?: string
    message?: string
    size?: 'sm' | 'md'
    disabled?: boolean
  }>(),
  {
    label: '删除',
    confirmLabel: '确认删除',
    cancelLabel: '取消',
    message: '确认删除？',
    size: 'md',
    disabled: false,
  },
)

const emit = defineEmits<{
  confirm: []
}>()

const isConfirming = ref(false)
const skipExitTransition = ref(false)
const confirmButton = ref<InstanceType<typeof AppButton> | null>(null)
const modalLayer = ref<HTMLElement | null>(null)
const route = inject(routeLocationKey, null)
let originalBodyOverflow = ''
useModalIsolation(() => isConfirming.value, modalLayer)

async function openConfirm() {
  isConfirming.value = true
  await nextTick()
  const button = confirmButton.value?.$el as HTMLButtonElement | undefined
  button?.focus()
}

function closeConfirm() {
  isConfirming.value = false
}

function dismissOnRouteChange() {
  if (!isConfirming.value) {
    return
  }

  skipExitTransition.value = true
  isConfirming.value = false
  void nextTick(() => {
    skipExitTransition.value = false
  })
}

function confirm() {
  emit('confirm')
  closeConfirm()
}

function lockBodyScroll() {
  if (typeof document === 'undefined') {
    return
  }

  originalBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') {
    return
  }

  document.body.style.overflow = originalBodyOverflow
}

watch(isConfirming, (value) => {
  if (value) {
    lockBodyScroll()
  } else {
    unlockBodyScroll()
  }
})

watch(
  () => route?.fullPath,
  () => {
    if (isConfirming.value) {
      dismissOnRouteChange()
    }
  },
)

onBeforeUnmount(unlockBodyScroll)
</script>

<template>
  <span class="relative inline-flex">
    <AppButton tone="ghost" :size="size" :disabled="disabled" @click="openConfirm">{{
      label
    }}</AppButton>
  </span>

  <Teleport to="body">
    <div
      ref="modalLayer"
      class="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4"
      @keydown.esc.stop.prevent="closeConfirm"
    >
      <Transition :css="!skipExitTransition" name="dm-fade">
        <button
          v-if="isConfirming"
          class="pointer-events-auto absolute inset-0 cursor-default bg-[var(--dm-overlay)]"
          type="button"
          aria-label="取消删除"
          @click="closeConfirm"
        ></button>
      </Transition>

      <Transition :css="!skipExitTransition" name="dm-panel">
        <section
          v-if="isConfirming"
          class="pointer-events-auto relative grid w-[min(24rem,calc(100vw-2rem))] gap-4 rounded-[calc(var(--dm-radius-surface)+2px)] border border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] p-5 text-left shadow-[var(--dm-shadow-elevated)]"
          role="dialog"
          aria-modal="true"
          aria-label="确认删除"
        >
          <div class="flex items-start gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--dm-danger-soft)] text-[var(--dm-danger)]"
            >
              <AppIcon class="h-5 w-5" name="alert" />
            </span>
            <p class="min-w-0 flex-1 pt-2 text-sm leading-6 text-[var(--dm-text)]">{{ message }}</p>
          </div>
          <div class="flex justify-end gap-2">
            <AppButton type="button" tone="ghost" :disabled="disabled" @click="closeConfirm">{{
              cancelLabel
            }}</AppButton>
            <AppButton
              ref="confirmButton"
              type="button"
              tone="danger"
              :disabled="disabled"
              @click="confirm"
              >{{ confirmLabel }}</AppButton
            >
          </div>
        </section>
      </Transition>
    </div>
  </Teleport>
</template>
