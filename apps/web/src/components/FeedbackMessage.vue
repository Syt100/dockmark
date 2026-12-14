<script setup lang="ts">
import AppIcon from './AppIcon.vue'

withDefaults(
  defineProps<{
    tone?: 'success' | 'error' | 'info'
    message: string | null
  }>(),
  {
    tone: 'info',
  },
)
</script>

<template>
  <Transition name="dm-feedback">
    <p
      v-if="message"
      :class="[
        'flex items-start gap-2 rounded-[var(--dm-radius-control)] border px-3.5 py-2.5 text-sm leading-6',
        tone === 'success' &&
          'border-transparent bg-[var(--dm-success-soft)] text-[var(--dm-success-text)]',
        tone === 'error' &&
          'border-transparent bg-[var(--dm-warning-soft)] text-[var(--dm-warning-text)]',
        tone === 'info' &&
          'border-transparent bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]',
      ]"
    >
      <AppIcon
        class="mt-[0.3rem] h-4 w-4 shrink-0"
        :name="tone === 'success' ? 'check' : tone === 'error' ? 'alert' : 'info'"
      />
      <span>{{ message }}</span>
    </p>
  </Transition>
</template>
