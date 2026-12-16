<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import AppIcon from './AppIcon.vue'

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(
  defineProps<{
    modelValue: string
    label: string
    name?: string
    placeholder: string
    shortcut?: boolean
  }>(),
  {
    shortcut: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const inputElement = ref<HTMLInputElement | null>(null)
const isFocused = ref(false)

function updateValue(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

function clear() {
  emit('update:modelValue', '')
  inputElement.value?.focus()
}

function handleShortcut(event: KeyboardEvent) {
  if (!props.shortcut || event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
    return
  }

  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  ) {
    return
  }

  if (
    document.querySelector(
      '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], dialog[open]',
    )
  ) {
    return
  }

  const input = inputElement.value
  if (!input || input.closest('[inert], [aria-hidden="true"]')) {
    return
  }

  event.preventDefault()
  input.focus()
}

onMounted(() => window.addEventListener('keydown', handleShortcut))
onBeforeUnmount(() => window.removeEventListener('keydown', handleShortcut))
</script>

<template>
  <div class="relative">
    <AppIcon
      class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dm-text-subtle)]"
      name="search"
    />
    <input
      ref="inputElement"
      v-bind="$attrs"
      :aria-label="label"
      :aria-keyshortcuts="shortcut ? '/' : undefined"
      class="dm-control dm-search-input w-full pl-10 pr-10"
      type="search"
      :name="name"
      :placeholder="placeholder"
      :value="modelValue"
      @blur="isFocused = false"
      @focus="isFocused = true"
      @input="updateValue"
    />
    <kbd
      v-if="shortcut && !modelValue && !isFocused"
      aria-hidden="true"
      class="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center rounded-md border border-[var(--dm-border)] bg-[var(--dm-surface-muted)] px-1.5 py-0.5 font-sans text-[0.6875rem] font-medium leading-4 text-[var(--dm-text-subtle)] sm:inline-flex"
    >
      /
    </kbd>
    <button
      v-if="modelValue"
      aria-label="清空搜索"
      class="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[var(--dm-radius-control)] text-[var(--dm-text-subtle)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] active:scale-[0.96] motion-reduce:active:scale-100"
      title="清空搜索"
      type="button"
      @click="clear"
    >
      <AppIcon class="h-4 w-4" name="close" />
    </button>
  </div>
</template>
