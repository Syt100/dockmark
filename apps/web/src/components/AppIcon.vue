<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  name: string
}>()

const icons: Record<string, string[]> = {
  alert: ['M12 4.5 21 19.5H3L12 4.5Z', 'M12 10v4', 'M12 17h.01'],
  apps: [
    'M4 4h4v4H4z',
    'M10 4h4v4h-4z',
    'M16 4h4v4h-4z',
    'M4 10h4v4H4z',
    'M10 10h4v4h-4z',
    'M16 10h4v4h-4z',
    'M4 16h4v4H4z',
    'M10 16h4v4h-4z',
    'M16 16h4v4h-4z',
  ],
  'arrow-left': ['M19 12H5', 'M11 6l-6 6 6 6'],
  'arrow-up-right': ['M7 17 17 7', 'M8 7h9v9'],
  categories: [
    'M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z',
  ],
  check: ['M5 12.5l4.5 4.5L19 7'],
  'chevron-down': ['M6 9l6 6 6-6'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  copy: ['M9 9h10v10H9z', 'M5 15H4V4h10v1'],
  download: ['M12 4v12', 'M7 11l5 5 5-5', 'M4 20h16'],
  edit: ['M4 20h4L19 9l-4-4L4 16v4Z', 'M13.5 6.5l4 4'],
  ellipsis: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  eye: [
    'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z',
    'M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z',
  ],
  'eye-off': [
    'M3 3l18 18',
    'M10.6 6.2A10.6 10.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17.4 17.4 0 0 1-3.1 3.7',
    'M6.3 7.9A16.5 16.5 0 0 0 2.5 12s3.5 6 9.5 6a10.9 10.9 0 0 0 4.3-.9',
    'M9.9 9.9a3 3 0 0 0 4.2 4.2',
  ],
  filter: ['M4 5h16l-6 7.2V19l-4 1.5v-8.3L4 5Z'],
  globe: [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    'M3.5 12h17',
    'M12 3c2.5 2.4 3.8 5.5 3.8 9s-1.3 6.6-3.8 9c-2.5-2.4-3.8-5.5-3.8-9S9.5 5.4 12 3Z',
  ],
  grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 11v5', 'M12 7.5h.01'],
  link: [
    'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1',
    'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  ],
  list: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
  logout: ['M9 5H5v14h4', 'M14 8l4 4-4 4', 'M18 12H9'],
  monitor: ['M4 5h16v11H4z', 'M9 20h6', 'M12 16v4'],
  moon: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z'],
  plus: ['M12 5v14', 'M5 12h14'],
  refresh: [
    'M20 11a8 8 0 0 0-14.6-4.4L4 8',
    'M4 4v4h4',
    'M4 13a8 8 0 0 0 14.6 4.4L20 16',
    'M20 20v-4h-4',
  ],
  search: ['M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z', 'M15.5 15.5 20 20'],
  services: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  shield: ['M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6l8-3Z'],
  sparkles: [
    'M12 3l1.8 4.8L18.6 9.6l-4.8 1.8L12 16.2l-1.8-4.8L5.4 9.6l4.8-1.8L12 3Z',
    'M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z',
  ],
  sun: [
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    'M12 2.5v2',
    'M12 19.5v2',
    'M4.9 4.9l1.4 1.4',
    'M17.7 17.7l1.4 1.4',
    'M2.5 12h2',
    'M19.5 12h2',
    'M4.9 19.1l1.4-1.4',
    'M17.7 6.3l1.4-1.4',
  ],
  tags: ['M3.5 11.5V5A1.5 1.5 0 0 1 5 3.5h6.5L20.5 12 12 20.5 3.5 11.5Z', 'M7.5 7.5h.01'],
  transfer: ['M4 8h15', 'M15.5 4.5 19 8l-3.5 3.5', 'M20 16H5', 'M8.5 12.5 5 16l3.5 3.5'],
  trash: ['M4 7h16', 'M9.5 7V4.5h5V7', 'M6.5 7l.9 12.5h9.2L17.5 7', 'M10 11v5.5', 'M14 11v5.5'],
  upload: ['M12 16V4', 'M7 9l5-5 5 5', 'M4 20h16'],
}

const paths = computed(() => icons[props.name] ?? [])
</script>

<template>
  <svg
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    stroke-width="1.75"
    viewBox="0 0 24 24"
  >
    <path v-for="(path, index) in paths" :key="index" :d="path" />
  </svg>
</template>
