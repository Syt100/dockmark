<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import type { ServiceItem } from '@dockmark/shared'

import { endpointKindLabels, statusLabels, statusToneClasses } from '../ui/labels'
import AppBadge from './AppBadge.vue'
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
const endpoints = computed(() => {
  const primary = primaryEndpoint.value

  if (!primary) {
    return props.item.endpoints
  }

  return [primary, ...props.item.endpoints.filter((endpoint) => endpoint.id !== primary.id)]
})

function shouldShowEndpointKind(endpoint: ServiceItem['endpoints'][number]) {
  return endpoint.label !== endpointKindLabels[endpoint.kind]
}
</script>

<template>
  <article
    :class="[
      'dm-surface dm-card flex h-full flex-col p-[var(--dm-panel-padding)]',
      item.status === 'hidden' ? 'opacity-80' : '',
      item.status === 'archived' ? 'opacity-60' : '',
    ]"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        <ServiceIcon
          :icon="item.icon"
          :icon-type="item.iconType"
          :name="item.name"
          :primary-url="primaryEndpoint?.url ?? null"
        />
        <div class="min-w-0 pt-0.5">
          <div class="flex min-w-0 flex-wrap items-center gap-2">
            <h3 class="truncate text-base font-semibold tracking-tight text-[var(--dm-text)]">
              {{ item.name }}
            </h3>
            <span
              v-if="item.status !== 'active'"
              :class="[
                'shrink-0 rounded-[var(--dm-radius-full)] px-2 py-0.5 text-[0.6875rem] font-medium',
                statusToneClasses[item.status],
              ]"
            >
              {{ statusLabels[item.status] }}
            </span>
          </div>
          <p
            v-if="item.description"
            class="mt-1 line-clamp-2 text-sm leading-6 text-[var(--dm-text-muted)]"
          >
            {{ item.description }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <RouterLink
          :to="editTo"
          aria-label="编辑服务"
          class="inline-flex h-9 w-9 items-center justify-center rounded-[var(--dm-radius-control)] text-[var(--dm-text-muted)] transition active:scale-[0.96] hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] motion-reduce:active:scale-100"
          title="编辑服务"
        >
          <AppIcon class="h-4 w-4" name="edit" />
        </RouterLink>
        <a
          v-if="primaryEndpoint"
          class="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-[var(--dm-radius-control)] px-3 py-1.5 text-sm font-medium text-[var(--dm-primary)] transition hover:bg-[var(--dm-primary-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
          :href="primaryEndpoint.url"
          target="_blank"
        >
          打开
          <AppIcon class="h-3.5 w-3.5" name="arrow-up-right" />
        </a>
      </div>
    </div>

    <div v-if="endpoints.length > 0" class="mt-4 grid gap-1.5">
      <a
        v-for="(endpoint, index) in endpoints"
        :key="endpoint.id"
        :class="[
          'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[var(--dm-radius-control)] px-3 py-2 text-sm transition',
          index === 0
            ? 'bg-[var(--dm-primary-soft)] font-medium text-[var(--dm-primary)] hover:bg-[var(--dm-primary-soft-hover)]'
            : 'text-[var(--dm-text-muted)] hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)]',
        ]"
        :href="endpoint.url"
        target="_blank"
      >
        <span class="flex min-w-0 items-center gap-2">
          <AppIcon class="h-3.5 w-3.5 shrink-0 opacity-70" :name="index === 0 ? 'globe' : 'link'" />
          <span class="min-w-0 truncate">{{ endpoint.label }}</span>
        </span>
        <span class="flex shrink-0 items-center gap-1.5">
          <AppBadge v-if="shouldShowEndpointKind(endpoint)">
            {{ endpointKindLabels[endpoint.kind] }}
          </AppBadge>
          <AppIcon class="h-3.5 w-3.5 opacity-50" name="arrow-up-right" />
        </span>
      </a>
    </div>
    <p v-else class="mt-4 text-sm text-[var(--dm-text-subtle)]">未配置地址</p>

    <p
      v-if="item.credentialHint"
      class="mt-3 flex items-start gap-2 rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-3 py-2 text-xs leading-5 text-[var(--dm-text-muted)]"
    >
      <AppIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" name="lock" />
      <span class="min-w-0 break-words">{{ item.credentialHint }}</span>
    </p>

    <div v-if="item.tags.length > 0" class="mt-3 flex flex-wrap gap-1.5">
      <AppBadge v-for="tag in item.tags" :key="tag.id">{{ tag.name }}</AppBadge>
    </div>
  </article>
</template>
