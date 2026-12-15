<script setup lang="ts">
import { useToast } from '../composables/toast'
import AppIcon from './AppIcon.vue'
import AppIconButton from './AppIconButton.vue'

const { toast, dismissToast } = useToast()
</script>

<template>
  <Teleport to="body">
    <div
      aria-live="polite"
      class="pointer-events-none fixed inset-x-4 bottom-[calc(var(--dm-bottom-nav-height)+env(safe-area-inset-bottom)+1rem)] z-[60] flex justify-center lg:inset-x-auto lg:bottom-6 lg:right-6 lg:justify-end"
      data-app-toast-layer
    >
      <Transition name="dm-toast">
        <div
          v-if="toast"
          :class="[
            'pointer-events-auto flex max-w-sm items-start gap-3 rounded-[var(--dm-radius-surface)] border px-4 py-3 text-sm leading-6 shadow-[var(--dm-shadow-elevated)] backdrop-blur-xl',
            toast.tone === 'success' &&
              'border-transparent bg-[var(--dm-success-soft)] text-[var(--dm-success-text)]',
            toast.tone === 'error' &&
              'border-transparent bg-[var(--dm-warning-soft)] text-[var(--dm-warning-text)]',
            toast.tone === 'info' &&
              'border-transparent bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]',
          ]"
          role="status"
          data-app-toast
        >
          <AppIcon
            class="mt-[0.3rem] h-4 w-4 shrink-0"
            :name="toast.tone === 'success' ? 'check' : toast.tone === 'error' ? 'alert' : 'info'"
          />
          <span class="min-w-0 flex-1 break-words font-medium">{{ toast.message }}</span>
          <AppIconButton
            class="-mr-1.5 -my-1.5 h-8 w-8 shrink-0"
            label="关闭提示"
            @click="dismissToast"
          >
            <AppIcon class="h-4 w-4" name="close" />
          </AppIconButton>
        </div>
      </Transition>
    </div>
  </Teleport>
</template>
