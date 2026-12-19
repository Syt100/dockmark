<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

import {
  initializeTheme,
  setThemePreference,
  themeLabels,
  themePreference,
  themePreferenceOptions,
  type ThemePreference,
} from '../theme'
import AppIcon from './AppIcon.vue'
import AppIconButton from './AppIconButton.vue'

const icons: Record<ThemePreference, string> = {
  system: 'monitor',
  light: 'sun',
  dark: 'moon',
}

const menuId = useId()
const root = ref<HTMLElement | null>(null)
const menuOpen = ref(false)
const stopTheme = initializeTheme()

const triggerLabel = computed(() => themeLabels.trigger[themePreference.value])
const triggerIcon = computed(() => icons[themePreference.value])

function toggleMenu() {
  menuOpen.value = !menuOpen.value
}

function closeMenu() {
  menuOpen.value = false
}

function selectPreference(preference: ThemePreference) {
  setThemePreference(preference)
  closeMenu()
}

function handleDocumentPointerDown(event: Event) {
  if (!menuOpen.value) {
    return
  }

  const target = event.target
  if (target instanceof Node && root.value?.contains(target)) {
    return
  }

  closeMenu()
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && menuOpen.value) {
    closeMenu()
  }
}

watch(
  () => themePreference.value,
  () => {
    closeMenu()
  },
)

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  stopTheme()
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <div ref="root" class="relative">
    <AppIconButton
      :aria-controls="menuId"
      :aria-expanded="menuOpen"
      aria-haspopup="menu"
      :label="triggerLabel"
      @click="toggleMenu"
    >
      <AppIcon class="dm-theme-icon h-5 w-5" :data-theme-icon="triggerIcon" :name="triggerIcon" />
    </AppIconButton>

    <Transition name="dm-feedback">
      <div
        v-if="menuOpen"
        :id="menuId"
        :aria-label="themeLabels.menu"
        class="absolute right-0 top-full z-30 mt-2 grid min-w-40 gap-1 rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] p-1.5 shadow-[var(--dm-shadow-elevated)]"
        role="menu"
      >
        <button
          v-for="option in themePreferenceOptions"
          :key="option"
          :aria-checked="themePreference === option"
          class="flex min-h-10 items-center justify-between gap-3 rounded-[calc(var(--dm-radius-control)-0.25rem)] px-3 text-left text-sm text-[var(--dm-text)] transition hover:bg-[var(--dm-surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dm-focus)] aria-checked:bg-[var(--dm-primary-soft)] aria-checked:text-[var(--dm-primary)]"
          role="menuitemradio"
          type="button"
          @click="selectPreference(option)"
        >
          <span>{{ themeLabels.options[option] }}</span>
          <AppIcon v-if="themePreference === option" class="h-4 w-4" name="check" />
        </button>
      </div>
    </Transition>
  </div>
</template>
