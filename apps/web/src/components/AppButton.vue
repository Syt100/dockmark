<script setup lang="ts">
import { buttonClasses, type ButtonSize, type ButtonTone } from '../ui/buttonStyles'

withDefaults(
  defineProps<{
    tone?: ButtonTone
    size?: ButtonSize
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
  }>(),
  {
    tone: 'secondary',
    size: 'md',
    type: 'button',
    disabled: false,
  },
)
</script>

<template>
  <button :class="buttonClasses(tone, size)" :disabled="disabled" :type="type">
    <slot />
  </button>
</template>
