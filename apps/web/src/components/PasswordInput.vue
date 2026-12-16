<script setup lang="ts">
import { ref } from 'vue'

import AppIcon from './AppIcon.vue'
import AppInput from './AppInput.vue'

defineOptions({
  inheritAttrs: false,
})

defineProps<{
  modelValue: string
  id: string
  label: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const visible = ref(false)

function updateValue(value: number | string) {
  emit('update:modelValue', String(value))
}
</script>

<template>
  <div class="grid gap-1.5">
    <label class="dm-label" :for="id">{{ label }}</label>
    <div class="relative">
      <AppInput
        :id="id"
        v-bind="$attrs"
        class="pr-11"
        :model-value="modelValue"
        :type="visible ? 'text' : 'password'"
        @update:model-value="updateValue"
      />
      <button
        :aria-controls="id"
        :aria-label="visible ? '隐藏密码' : '显示密码'"
        :aria-pressed="visible"
        class="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-[var(--dm-radius-control)] text-[var(--dm-text-muted)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] active:scale-[0.96] motion-reduce:active:scale-100"
        :title="visible ? '隐藏密码' : '显示密码'"
        type="button"
        @click="visible = !visible"
      >
        <AppIcon class="h-4 w-4" :name="visible ? 'eye-off' : 'eye'" />
      </button>
    </div>
  </div>
</template>
