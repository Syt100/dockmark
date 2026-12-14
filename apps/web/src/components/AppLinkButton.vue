<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import { buttonClasses, type ButtonSize, type ButtonTone } from '../ui/buttonStyles'

withDefaults(
  defineProps<{
    to: RouteLocationRaw
    tone?: ButtonTone
    size?: ButtonSize
  }>(),
  {
    tone: 'secondary',
    size: 'md',
  },
)
</script>

<template>
  <RouterLink :class="buttonClasses(tone, size)" :to="to">
    <slot />
  </RouterLink>
</template>
