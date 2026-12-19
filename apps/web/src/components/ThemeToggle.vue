<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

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
const menu = ref<HTMLElement | null>(null)
const menuOpen = ref(false)
const stopTheme = initializeTheme()

const triggerLabel = computed(() => themeLabels.trigger[themePreference.value])
const triggerIcon = computed(() => icons[themePreference.value])

function getTrigger(): HTMLButtonElement | null {
  return root.value?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]') ?? null
}

function getMenuItems(): HTMLButtonElement[] {
  if (!menu.value) {
    return []
  }

  return Array.from(menu.value.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'))
}

function focusTrigger() {
  getTrigger()?.focus()
}

function focusOption(index: number) {
  const items = getMenuItems()
  if (items.length === 0) {
    return
  }

  const normalizedIndex = ((index % items.length) + items.length) % items.length
  items[normalizedIndex]?.focus()
}

async function openMenu() {
  menuOpen.value = true
  await nextTick()

  const items = getMenuItems()
  const checkedIndex = items.findIndex((item) => item.getAttribute('aria-checked') === 'true')
  focusOption(checkedIndex >= 0 ? checkedIndex : 0)
}

function closeMenu() {
  menuOpen.value = false
}

function closeMenuAndFocusTrigger() {
  closeMenu()
  focusTrigger()
}

function toggleMenu() {
  if (menuOpen.value) {
    closeMenu()
    return
  }

  void openMenu()
}

function selectPreference(preference: ThemePreference) {
  setThemePreference(preference)
  closeMenuAndFocusTrigger()
}

function handleMenuKeydown(event: KeyboardEvent) {
  const items = getMenuItems()
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      focusOption(currentIndex < 0 ? 0 : currentIndex + 1)
      break
    case 'ArrowUp':
      event.preventDefault()
      focusOption(currentIndex < 0 ? items.length - 1 : currentIndex - 1)
      break
    case 'Home':
      event.preventDefault()
      focusOption(0)
      break
    case 'End':
      event.preventDefault()
      focusOption(items.length - 1)
      break
    case 'Tab':
      // Let focus move naturally to the next/previous control; closing the menu
      // removes the options without pulling focus back to the trigger.
      closeMenu()
      break
  }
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
    event.preventDefault()
    closeMenuAndFocusTrigger()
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
        ref="menu"
        :aria-label="themeLabels.menu"
        class="absolute right-0 top-full z-30 mt-2 grid min-w-40 gap-1 rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] p-1.5 shadow-[var(--dm-shadow-elevated)]"
        role="menu"
        @keydown="handleMenuKeydown"
      >
        <button
          v-for="option in themePreferenceOptions"
          :key="option"
          :aria-checked="themePreference === option"
          class="flex min-h-10 items-center justify-between gap-3 rounded-[calc(var(--dm-radius-control)-0.25rem)] px-3 text-left text-sm text-[var(--dm-text)] transition hover:bg-[var(--dm-surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dm-focus)] aria-checked:bg-[var(--dm-primary-soft)] aria-checked:text-[var(--dm-primary)]"
          role="menuitemradio"
          tabindex="-1"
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
