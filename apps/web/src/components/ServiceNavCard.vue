<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import type { ServiceItem } from '@dockmark/shared'

import { showToast } from '../composables/toast'
import { copyTextToClipboard } from '../ui/clipboard'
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
const secondaryEndpoints = computed(() => {
  const primary = primaryEndpoint.value

  if (!primary) {
    return []
  }

  return props.item.endpoints.filter((endpoint) => endpoint.id !== primary.id)
})
const isSecondaryOpen = ref(false)
const secondaryEndpointsId = computed(() => `service-${props.item.id}-secondary-endpoints`)

function shouldShowEndpointKind(endpoint: ServiceItem['endpoints'][number]) {
  return endpoint.label !== endpointKindLabels[endpoint.kind]
}

async function copyPrimaryEndpoint() {
  const primary = primaryEndpoint.value

  if (!primary) {
    return
  }

  const copied = await copyTextToClipboard(primary.url)
  showToast(copied ? '地址已复制' : '复制失败，请手动复制', { tone: copied ? 'success' : 'error' })
}
</script>

<template>
  <article
    :class="[
      'dm-surface dm-card group relative flex h-full flex-col p-[var(--dm-panel-padding)]',
      item.status === 'hidden' ? 'opacity-80' : '',
      item.status === 'archived' ? 'opacity-60' : '',
    ]"
  >
    <div class="flex min-w-0 items-start gap-3 pr-11">
      <ServiceIcon
        :icon="item.icon"
        :icon-type="item.iconType"
        :name="item.name"
        :primary-url="primaryEndpoint?.url ?? null"
      />
      <div class="min-w-0 flex-1 pt-0.5">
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

    <div class="mt-4 flex items-stretch gap-2">
      <a
        v-if="primaryEndpoint"
        :aria-label="`打开 ${item.name}：${primaryEndpoint.label}`"
        class="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-[var(--dm-radius-control)] bg-[var(--dm-primary-soft)] px-3.5 py-2.5 text-[var(--dm-primary)] transition-colors hover:bg-[var(--dm-primary-soft-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] after:absolute after:inset-0 after:content-['']"
        :href="primaryEndpoint.url"
        rel="noopener noreferrer"
        :title="primaryEndpoint.url"
        target="_blank"
      >
        <span class="flex min-w-0 items-center gap-2">
          <AppIcon class="h-4 w-4 shrink-0 opacity-80" name="globe" />
          <span class="min-w-0">
            <span class="block truncate text-sm font-semibold">{{ primaryEndpoint.label }}</span>
            <span class="mt-0.5 block truncate text-xs font-normal opacity-75">
              {{ primaryEndpoint.url }}
            </span>
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-1 text-sm font-semibold">
          打开
          <AppIcon class="dm-arrow h-3.5 w-3.5" name="arrow-up-right" />
        </span>
      </a>
      <button
        v-if="primaryEndpoint"
        aria-label="复制主地址"
        class="relative z-10 inline-flex w-11 shrink-0 items-center justify-center rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface)] text-[var(--dm-text-muted)] transition hover:border-[var(--dm-border-strong)] hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] active:scale-[0.96] motion-reduce:active:scale-100"
        title="复制主地址"
        type="button"
        @click="copyPrimaryEndpoint"
      >
        <AppIcon class="h-4 w-4" name="copy" />
      </button>
      <p
        v-else
        class="flex-1 rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--dm-text-subtle)]"
      >
        未配置地址
      </p>
    </div>

    <div
      v-if="secondaryEndpoints.length > 0"
      class="relative z-10 mt-2 rounded-[var(--dm-radius-control)]"
    >
      <button
        type="button"
        :aria-expanded="isSecondaryOpen"
        :aria-controls="secondaryEndpointsId"
        class="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--dm-radius-control)] px-3.5 py-2 text-xs font-medium text-[var(--dm-text-muted)] transition-colors hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
        @click="isSecondaryOpen = !isSecondaryOpen"
      >
        <span class="flex items-center gap-1.5">
          <AppIcon class="h-3.5 w-3.5" name="link" />
          其他地址
        </span>
        <span class="flex items-center gap-1.5">
          <span
            class="rounded-[var(--dm-radius-full)] bg-[var(--dm-surface-muted)] px-2 py-0.5 text-[0.6875rem] tabular-nums"
          >
            {{ secondaryEndpoints.length }}
          </span>
          <AppIcon
            :class="['dm-disclosure-chevron h-3.5 w-3.5', isSecondaryOpen ? 'is-open' : '']"
            name="chevron-down"
          />
        </span>
      </button>
      <div
        :id="secondaryEndpointsId"
        :aria-hidden="!isSecondaryOpen"
        :class="['dm-collapse', isSecondaryOpen ? 'is-open' : '']"
        :inert="!isSecondaryOpen"
      >
        <div class="min-h-0 overflow-hidden">
          <div class="pt-1">
            <div class="grid gap-1 border-t border-[var(--dm-border)] pt-2">
              <a
                v-for="(endpoint, index) in secondaryEndpoints"
                :key="endpoint.id"
                :style="{ '--dm-item-index': index }"
                class="dm-collapse-item relative z-10 grid min-h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[var(--dm-radius-control)] px-3.5 py-2 text-sm text-[var(--dm-text-muted)] transition-colors hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
                :href="endpoint.url"
                rel="noopener noreferrer"
                target="_blank"
              >
                <span class="min-w-0 truncate font-medium">{{ endpoint.label }}</span>
                <span class="flex shrink-0 items-center gap-1.5">
                  <AppBadge v-if="shouldShowEndpointKind(endpoint)">
                    {{ endpointKindLabels[endpoint.kind] }}
                  </AppBadge>
                  <AppIcon class="dm-arrow h-3.5 w-3.5 opacity-50" name="arrow-up-right" />
                </span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="item.credentialHint || item.tags.length > 0" class="mt-auto pt-3">
      <p
        v-if="item.credentialHint"
        class="flex items-start gap-1.5 text-xs leading-5 text-[var(--dm-text-subtle)]"
        :title="item.credentialHint"
      >
        <AppIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" name="lock" />
        <span class="min-w-0 break-words">{{ item.credentialHint }}</span>
      </p>
      <div v-if="item.tags.length > 0" class="mt-2.5 flex flex-wrap gap-1.5">
        <AppBadge v-for="tag in item.tags" :key="tag.id">{{ tag.name }}</AppBadge>
      </div>
    </div>

    <RouterLink
      :to="editTo"
      aria-label="编辑服务"
      class="absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-[var(--dm-radius-control)] bg-[var(--dm-surface)] text-[var(--dm-text-muted)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
      title="编辑服务"
    >
      <AppIcon class="h-4 w-4" name="edit" />
    </RouterLink>
  </article>
</template>
