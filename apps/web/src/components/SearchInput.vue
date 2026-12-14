<script setup lang="ts">
import AppIcon from './AppIcon.vue'

defineOptions({
  inheritAttrs: false,
})

defineProps<{
  modelValue: string
  label: string
  name?: string
  placeholder: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

function updateValue(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="relative">
    <AppIcon
      class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dm-text-subtle)]"
      name="search"
    />
    <input
      v-bind="$attrs"
      :aria-label="label"
      class="dm-control w-full pl-10"
      type="search"
      :name="name"
      :placeholder="placeholder"
      :value="modelValue"
      @input="updateValue"
    />
  </div>
</template>
