<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from './AppIcon.vue'
import AppIconButton from './AppIconButton.vue'

type ThemeMode = 'light' | 'dark'

const themeStorageKey = 'dockmark-theme'

function readStoredTheme(): ThemeMode {
  const storedTheme = localStorage.getItem(themeStorageKey)
  if (storedTheme === 'dark' || storedTheme === 'light') {
    return storedTheme
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const mode = ref<ThemeMode>(readStoredTheme())
const isDark = computed(() => mode.value === 'dark')
const label = computed(() => (isDark.value ? '切换到浅色模式' : '切换到深色模式'))

watch(
  mode,
  (nextMode) => {
    document.documentElement.classList.toggle('dark', nextMode === 'dark')
    localStorage.setItem(themeStorageKey, nextMode)
  },
  { immediate: true },
)

function toggleTheme() {
  mode.value = isDark.value ? 'light' : 'dark'
}
</script>

<template>
  <AppIconButton :label="label" @click="toggleTheme">
    <AppIcon class="dm-theme-icon h-5 w-5" :name="isDark ? 'sun' : 'moon'" />
  </AppIconButton>
</template>
