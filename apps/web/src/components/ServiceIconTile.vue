<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import type { ServiceItem } from '@dockmark/shared'

import { statusLabels } from '../ui/labels'
import AppIcon from './AppIcon.vue'
import ServiceIcon from './ServiceIcon.vue'

const props = defineProps<{
  item: ServiceItem
  editTo: RouteLocationRaw
}>()

const primaryEndpoint = computed(
  () =>
    props.item.endpoints.find((endpoint) => endpoint.isPrimary) ?? props.item.endpoints[0] ?? null,
)
const isInactive = computed(() => props.item.status !== 'active')
const openLabel = computed(() => {
  const status = isInactive.value ? `（${statusLabels[props.item.status]}）` : ''

  return `打开 ${props.item.name}${status}：${primaryEndpoint.value?.label ?? ''}`
})
</script>

<template>
  <article
    :class="[
      'dm-icon-tile group relative flex min-h-[7.25rem] min-w-0 flex-col items-center rounded-[var(--dm-radius-surface)] px-0.5 pb-3 pt-8 sm:min-h-[8.5rem] sm:px-2',
      item.status === 'hidden' ? 'opacity-75' : '',
      item.status === 'archived' ? 'opacity-60' : '',
    ]"
  >
    <a
      v-if="primaryEndpoint"
      :aria-label="openLabel"
      class="flex w-full min-w-0 flex-col items-center gap-2.5 rounded-[var(--dm-radius-control)] after:absolute after:inset-0 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
      :href="primaryEndpoint.url"
      rel="noopener noreferrer"
      target="_blank"
      :title="primaryEndpoint.url"
    >
      <ServiceIcon
        :icon="item.icon"
        :icon-type="item.iconType"
        :name="item.name"
        :primary-url="primaryEndpoint.url"
        size="lg"
      />
      <span
        class="line-clamp-2 w-full break-words text-center text-[0.75rem] font-medium leading-4 text-[var(--dm-text)] sm:text-[0.8125rem] sm:leading-5"
        data-service-tile-name
        :title="item.name"
      >
        {{ item.name }}
      </span>
      <span v-if="isInactive" class="sr-only">{{ statusLabels[item.status] }}</span>
    </a>
    <div
      v-else
      class="flex w-full min-w-0 flex-col items-center gap-2.5"
      :title="`${item.name} 未配置地址`"
    >
      <ServiceIcon
        :icon="item.icon"
        :icon-type="item.iconType"
        :name="item.name"
        :primary-url="null"
        size="lg"
      />
      <span
        class="line-clamp-2 w-full break-words text-center text-[0.75rem] font-medium leading-4 text-[var(--dm-text)] sm:text-[0.8125rem] sm:leading-5"
        data-service-tile-name
        :title="item.name"
      >
        {{ item.name }}
      </span>
      <span v-if="isInactive" class="sr-only">{{ statusLabels[item.status] }}</span>
    </div>

    <RouterLink
      :to="editTo"
      aria-label="编辑服务"
      class="dm-icon-tile-edit absolute right-1 top-1 z-10 inline-flex h-8 w-8 items-center justify-center rounded-[var(--dm-radius-control)] border border-transparent text-[var(--dm-text-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
      title="编辑服务"
    >
      <AppIcon class="h-3.5 w-3.5" name="edit" />
    </RouterLink>
  </article>
</template>
