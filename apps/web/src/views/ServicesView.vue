<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import type { Category, ServiceItem } from '@dockmark/shared'

import { deleteItem, fetchCategories, fetchItems } from '../api/client'
import AppBadge from '../components/AppBadge.vue'
import AppButton from '../components/AppButton.vue'
import AppIcon from '../components/AppIcon.vue'
import AppIconButton from '../components/AppIconButton.vue'
import AppLinkButton from '../components/AppLinkButton.vue'
import AppSelect from '../components/AppSelect.vue'
import ConfirmAction from '../components/ConfirmAction.vue'
import FeedbackMessage from '../components/FeedbackMessage.vue'
import ListLoadingSkeleton from '../components/ListLoadingSkeleton.vue'
import PageHeader from '../components/PageHeader.vue'
import RefreshIndicator from '../components/RefreshIndicator.vue'
import SearchInput from '../components/SearchInput.vue'
import ServiceIcon from '../components/ServiceIcon.vue'
import ServiceIconTile from '../components/ServiceIconTile.vue'
import ServiceNavCard from '../components/ServiceNavCard.vue'
import { useManagementList } from '../composables/managementList'
import { showToast } from '../composables/toast'
import { copyTextToClipboard } from '../ui/clipboard'
import { endpointKindLabels, statusLabels, statusToneClasses } from '../ui/labels'
import { matchesSearchQuery } from '../ui/search'

type ServiceViewMode = 'cards' | 'icons' | 'list'

type IconCategoryTab = {
  id: string
  name: string
  icon: string | null
}

type ServiceRow = {
  item: ServiceItem
  categoryName: string
  primaryEndpoint: ServiceItem['endpoints'][number] | null
  visibleTags: ServiceItem['tags']
  hiddenTagCount: number
}

type ServiceCardGroup = {
  id: string
  name: string
  icon: string | null
  items: ServiceItem[]
}

const route = useRoute()
const router = useRouter()
const categories = ref<Category[]>([])
const query = ref('')
const selectedCategoryId = ref('')
const selectedStatus = ref('')
const selectedTagId = ref('')
const areFiltersOpen = ref(false)

const {
  records: items,
  error,
  feedback,
  isLoading,
  isRefreshing,
  load,
  applySavedFlash,
  remove,
} = useManagementList<ServiceItem>({
  async loadRecords() {
    const [nextItems, nextCategories] = await Promise.all([fetchItems(), fetchCategories()])
    categories.value = nextCategories
    return nextItems
  },
  deleteRecord: deleteItem,
  loadErrorMessage: '加载服务失败',
  deleteErrorMessage: '删除服务失败',
  deleteSuccessMessage: '服务已删除',
  savedMessages: {
    created: '服务已创建',
    updated: '服务已保存',
  },
})

const hasEditor = computed(() => route.name === 'service-new' || route.name === 'service-edit')
const viewMode = computed<ServiceViewMode>(() => {
  if (route.query.view === 'list') {
    return 'list'
  }

  if (route.query.view === 'icons') {
    return 'icons'
  }

  return 'cards'
})
const hasFilters = computed(
  () =>
    query.value.trim().length > 0 ||
    selectedCategoryId.value !== '' ||
    selectedStatus.value !== '' ||
    selectedTagId.value !== '',
)
const activeFilterCount = computed(() => {
  const values =
    viewMode.value === 'icons'
      ? [selectedStatus.value, selectedTagId.value]
      : [selectedCategoryId.value, selectedStatus.value, selectedTagId.value]

  return values.filter(Boolean).length
})
const categoryById = computed(
  () => new Map(categories.value.map((category) => [category.id, category.name])),
)
const availableTags = computed(() => {
  const map = new Map<string, ServiceItem['tags'][number]>()

  for (const item of items.value) {
    for (const tag of item.tags) {
      map.set(tag.id, tag)
    }
  }

  return [...map.values()].sort((left, right) => left.name.localeCompare(right.name))
})

function matchesNonCategoryFilters(item: ServiceItem) {
  return (
    matchesSearchQuery(query.value, [
      item.name,
      item.description ?? '',
      item.credentialHint ?? '',
      categoryById.value.get(item.categoryId ?? '') ?? '',
      ...item.tags.map((tag) => tag.name),
      ...item.endpoints.map((endpoint) => `${endpoint.label} ${endpoint.url} ${endpoint.kind}`),
    ]) &&
    (!selectedStatus.value || item.status === selectedStatus.value) &&
    (!selectedTagId.value || item.tags.some((tag) => tag.id === selectedTagId.value))
  )
}

const itemsMatchingNonCategoryFilters = computed(() =>
  items.value.filter((item) => matchesNonCategoryFilters(item)),
)

const filteredItems = computed(() =>
  itemsMatchingNonCategoryFilters.value.filter(
    (item) =>
      !selectedCategoryId.value ||
      (selectedCategoryId.value === '__uncategorized'
        ? item.categoryId === null
        : item.categoryId === selectedCategoryId.value),
  ),
)

const iconCategoryTabs = computed<IconCategoryTab[]>(() => {
  const tabs = categories.value
    .filter((category) => items.value.some((item) => item.categoryId === category.id))
    .map((category) => ({
      id: category.id,
      name: category.name,
      icon: category.icon || null,
    }))

  if (items.value.some((item) => item.categoryId === null)) {
    tabs.push({
      id: '__uncategorized',
      name: '未分类',
      icon: null,
    })
  }

  return tabs
})

const iconItems = computed(() => {
  const categoryRank = new Map(categories.value.map((category, index) => [category.id, index]))
  const uncategorizedRank = categories.value.length

  return filteredItems.value
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const leftRank = left.item.categoryId
        ? (categoryRank.get(left.item.categoryId) ?? uncategorizedRank)
        : uncategorizedRank
      const rightRank = right.item.categoryId
        ? (categoryRank.get(right.item.categoryId) ?? uncategorizedRank)
        : uncategorizedRank

      return leftRank - rightRank || left.index - right.index
    })
    .map((entry) => entry.item)
})

const canShowAllCategoriesInIconEmpty = computed(
  () =>
    viewMode.value === 'icons' &&
    selectedCategoryId.value !== '' &&
    filteredItems.value.length === 0 &&
    itemsMatchingNonCategoryFilters.value.length > 0,
)

const cardGroups = computed<ServiceCardGroup[]>(() => {
  const groups = categories.value
    .map((category) => ({
      id: category.id,
      name: category.name,
      icon: category.icon,
      items: filteredItems.value.filter((item) => item.categoryId === category.id),
    }))
    .filter((group) => group.items.length > 0)

  const uncategorized = filteredItems.value.filter((item) => item.categoryId === null)

  if (uncategorized.length > 0) {
    groups.push({
      id: '__uncategorized',
      name: '未分类',
      icon: null,
      items: uncategorized,
    })
  }

  return groups
})

const serviceRows = computed<ServiceRow[]>(() =>
  filteredItems.value.map((item) => ({
    item,
    categoryName: categoryById.value.get(item.categoryId ?? '') ?? '未分类',
    primaryEndpoint:
      item.endpoints.find((endpoint) => endpoint.isPrimary) ?? item.endpoints[0] ?? null,
    visibleTags: item.tags.slice(0, 3),
    hiddenTagCount: Math.max(item.tags.length - 3, 0),
  })),
)

const returnViewQuery = computed(() => (viewMode.value === 'cards' ? {} : { view: viewMode.value }))
const newServiceTo = computed(() => ({
  path: '/services/new',
  query: returnViewQuery.value,
}))

function editorTo(id: string) {
  return {
    path: `/services/${id}/edit`,
    query: returnViewQuery.value,
  }
}

function rowStateClass(status: ServiceItem['status']) {
  if (status === 'hidden') {
    return 'opacity-75'
  }

  if (status === 'archived') {
    return 'opacity-60'
  }

  return ''
}

function clearFilters() {
  query.value = ''
  selectedCategoryId.value = ''
  selectedStatus.value = ''
  selectedTagId.value = ''
}

function toggleFilters() {
  areFiltersOpen.value = !areFiltersOpen.value
}

function setView(mode: ServiceViewMode) {
  const nextQuery = { ...route.query }
  delete nextQuery.saved

  if (mode === 'cards') {
    delete nextQuery.view
  } else {
    nextQuery.view = mode
  }

  void router.replace({ path: '/services', query: nextQuery })
}

onMounted(() => {
  applySavedFlash(route.query.saved)
  void load()
})

async function copyEndpointUrl(url: string) {
  const copied = await copyTextToClipboard(url)
  showToast(copied ? '地址已复制' : '复制失败，请手动复制', { tone: copied ? 'success' : 'error' })
}

watch(
  () => route.fullPath,
  () => {
    const hasSavedFlash = applySavedFlash(route.query.saved)

    if (!hasEditor.value && hasSavedFlash) {
      void load()
    }
  },
)
</script>

<template>
  <main class="dm-page-grid">
    <div :class="hasEditor ? 'hidden md:grid md:gap-[var(--dm-section-gap)]' : 'dm-page-grid'">
      <section class="grid gap-4">
        <PageHeader title="服务" description="用卡片、图标或列表方式快速打开并管理服务。">
          <template #actions>
            <RefreshIndicator :active="isRefreshing" />
            <AppLinkButton :to="newServiceTo" tone="primary">
              <AppIcon class="mr-1.5 h-4 w-4" name="plus" />
              新建服务
            </AppLinkButton>
          </template>
        </PageHeader>

        <div class="grid">
          <div class="flex flex-wrap items-center gap-2">
            <div class="min-w-[12rem] flex-1 sm:min-w-[16rem]">
              <SearchInput
                v-model="query"
                label="搜索服务"
                name="services-search"
                placeholder="搜索服务、URL、分类或标签"
                shortcut
              />
            </div>

            <AppIconButton
              class="relative shrink-0 border border-[var(--dm-border)] bg-[var(--dm-surface)] shadow-[var(--dm-shadow-surface)]"
              :label="areFiltersOpen ? '收起筛选' : '展开筛选'"
              :aria-expanded="areFiltersOpen"
              aria-controls="service-filters"
              @click="toggleFilters"
            >
              <AppIcon class="h-4 w-4" name="filter" />
              <span
                v-if="activeFilterCount > 0"
                aria-hidden="true"
                class="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--dm-primary)] px-1 text-[0.625rem] font-semibold leading-none text-[var(--dm-on-primary)]"
              >
                {{ activeFilterCount }}
              </span>
            </AppIconButton>

            <div
              class="inline-flex items-center rounded-[var(--dm-radius-full)] border border-[var(--dm-border)] bg-[var(--dm-surface)] p-1 shadow-[var(--dm-shadow-surface)]"
              role="group"
              aria-label="服务显示方式"
            >
              <AppIconButton
                label="卡片视图"
                :aria-pressed="viewMode === 'cards'"
                :class="
                  viewMode === 'cards'
                    ? 'bg-[var(--dm-primary-soft)] text-[var(--dm-primary)] hover:bg-[var(--dm-primary-soft-hover)]'
                    : undefined
                "
                @click="setView('cards')"
              >
                <AppIcon class="h-4 w-4" name="grid" />
              </AppIconButton>
              <AppIconButton
                label="图标视图"
                :aria-pressed="viewMode === 'icons'"
                :class="
                  viewMode === 'icons'
                    ? 'bg-[var(--dm-primary-soft)] text-[var(--dm-primary)] hover:bg-[var(--dm-primary-soft-hover)]'
                    : undefined
                "
                @click="setView('icons')"
              >
                <AppIcon class="h-4 w-4" name="apps" />
              </AppIconButton>
              <AppIconButton
                label="列表视图"
                :aria-pressed="viewMode === 'list'"
                :class="
                  viewMode === 'list'
                    ? 'bg-[var(--dm-primary-soft)] text-[var(--dm-primary)] hover:bg-[var(--dm-primary-soft-hover)]'
                    : undefined
                "
                @click="setView('list')"
              >
                <AppIcon class="h-4 w-4" name="list" />
              </AppIconButton>
            </div>

            <AppButton
              v-if="hasFilters"
              class="ml-auto"
              size="sm"
              tone="ghost"
              type="button"
              @click="clearFilters"
            >
              清空筛选
            </AppButton>
          </div>

          <div
            data-service-filter-collapse
            :data-state="areFiltersOpen ? 'open' : 'closed'"
            :class="[
              'grid transition-[grid-template-rows] duration-[var(--dm-motion-slow)] ease-[var(--dm-motion-ease)] motion-reduce:transition-none',
              areFiltersOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
            ]"
          >
            <div class="min-h-0 overflow-hidden" :inert="!areFiltersOpen">
              <section
                id="service-filters"
                :class="[
                  'dm-surface p-3 transition-opacity duration-[var(--dm-motion-base)] sm:p-4',
                  areFiltersOpen ? 'mt-3 opacity-100' : 'opacity-0',
                ]"
                :aria-hidden="!areFiltersOpen"
              >
                <div
                  :class="[
                    'grid gap-3',
                    viewMode === 'icons' ? 'sm:grid-cols-2' : 'md:grid-cols-3',
                  ]"
                >
                  <AppSelect
                    v-if="viewMode !== 'icons'"
                    v-model="selectedCategoryId"
                    aria-label="按分类筛选服务"
                    name="services-category-filter"
                  >
                    <option value="">全部分类</option>
                    <option value="__uncategorized">未分类</option>
                    <option v-for="category in categories" :key="category.id" :value="category.id">
                      {{ category.name }}
                    </option>
                  </AppSelect>
                  <AppSelect
                    v-model="selectedStatus"
                    aria-label="按状态筛选服务"
                    name="services-status-filter"
                  >
                    <option value="">全部状态</option>
                    <option v-for="(label, value) in statusLabels" :key="value" :value="value">
                      {{ label }}
                    </option>
                  </AppSelect>
                  <AppSelect
                    v-model="selectedTagId"
                    aria-label="按标签筛选服务"
                    name="services-tag-filter"
                  >
                    <option value="">全部标签</option>
                    <option v-for="tag in availableTags" :key="tag.id" :value="tag.id">
                      {{ tag.name }}
                    </option>
                  </AppSelect>
                </div>
              </section>
            </div>
          </div>

          <div
            v-if="viewMode === 'icons'"
            class="dm-chip-scroll -mx-1 mt-3 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
            role="group"
            aria-label="按分类切换服务"
          >
            <button
              type="button"
              class="dm-category-chip"
              :aria-pressed="selectedCategoryId === ''"
              @click="selectedCategoryId = ''"
            >
              全部
            </button>
            <button
              v-for="tab in iconCategoryTabs"
              :key="tab.id"
              type="button"
              class="dm-category-chip"
              :aria-pressed="selectedCategoryId === tab.id"
              @click="selectedCategoryId = tab.id"
            >
              <span v-if="tab.icon" aria-hidden="true" class="text-[0.95rem] leading-none">
                {{ tab.icon }}
              </span>
              <span>{{ tab.name }}</span>
            </button>
          </div>
        </div>
      </section>

      <FeedbackMessage tone="success" :message="feedback" />
      <FeedbackMessage tone="error" :message="error" />

      <ListLoadingSkeleton v-if="isLoading" :variant="viewMode" label="正在加载服务..." />

      <section
        v-else-if="filteredItems.length === 0"
        class="dm-surface flex flex-col items-center px-6 py-14 text-center"
      >
        <span
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
        >
          <AppIcon class="h-6 w-6" name="services" />
        </span>
        <p class="mt-4 text-base font-semibold text-[var(--dm-text)]">
          {{
            canShowAllCategoriesInIconEmpty
              ? '当前分类下没有符合条件的服务'
              : hasFilters
                ? '没有符合筛选条件的服务'
                : '还没有服务'
          }}
        </p>
        <p class="mt-1 max-w-sm text-sm leading-6 text-[var(--dm-text-muted)]">
          {{
            canShowAllCategoriesInIconEmpty
              ? '可以切换到“全部”查看其他匹配结果，或调整筛选条件。'
              : hasFilters
                ? '调整搜索或筛选条件后再试，或清空筛选。'
                : '可以新建服务，开始整理自部署入口。'
          }}
        </p>
        <div class="mt-5 flex flex-wrap justify-center gap-2">
          <AppButton
            v-if="canShowAllCategoriesInIconEmpty"
            tone="primary"
            type="button"
            @click="selectedCategoryId = ''"
          >
            查看全部分类
          </AppButton>
          <AppButton v-if="hasFilters" type="button" @click="clearFilters">清空筛选</AppButton>
          <AppLinkButton
            :to="newServiceTo"
            :tone="canShowAllCategoriesInIconEmpty ? 'secondary' : 'primary'"
          >
            新建服务
          </AppLinkButton>
        </div>
      </section>

      <template v-else-if="viewMode === 'cards'">
        <section v-for="group in cardGroups" :key="group.id" class="grid gap-4">
          <div class="flex items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-2.5">
              <span
                v-if="group.icon"
                aria-hidden="true"
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.7rem] bg-[var(--dm-surface-muted)] text-lg leading-none ring-1 ring-inset ring-[var(--dm-border)]"
              >
                {{ group.icon }}
              </span>
              <h2 class="truncate text-lg font-semibold tracking-tight text-[var(--dm-text)]">
                {{ group.name }}
              </h2>
            </div>
            <span
              class="shrink-0 rounded-[var(--dm-radius-full)] bg-[var(--dm-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--dm-text-muted)]"
            >
              {{ group.items.length }} 个服务
            </span>
          </div>

          <TransitionGroup
            name="dm-list"
            tag="div"
            class="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            <ServiceNavCard
              v-for="item in group.items"
              :key="item.id"
              :edit-to="editorTo(item.id)"
              :item="item"
            />
          </TransitionGroup>
        </section>
      </template>

      <template v-else-if="viewMode === 'icons'">
        <div
          class="grid grid-cols-4 gap-x-1.5 gap-y-3 sm:grid-cols-5 sm:gap-x-2 sm:gap-y-4 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8"
          data-services-icon-grid
        >
          <ServiceIconTile
            v-for="item in iconItems"
            :key="item.id"
            :edit-to="editorTo(item.id)"
            :item="item"
          />
        </div>
      </template>

      <section v-else>
        <div class="dm-list-shell hidden xl:block">
          <table class="w-full table-fixed text-left text-sm">
            <colgroup>
              <col class="w-[27%]" />
              <col class="w-[22%]" />
              <col class="w-[13%]" />
              <col class="w-[21%]" />
              <col class="w-[17%]" />
            </colgroup>
            <thead class="dm-list-head text-[0.6875rem] font-medium uppercase tracking-wider">
              <tr>
                <th class="px-4 py-3.5 font-medium">服务</th>
                <th class="px-3 py-3.5 font-medium">主地址</th>
                <th class="px-3 py-3.5 font-medium">标签</th>
                <th class="px-3 py-3.5 font-medium">凭据与地址</th>
                <th class="px-4 py-3.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <TransitionGroup name="dm-list" tag="tbody" class="divide-y divide-[var(--dm-border)]">
              <tr
                v-for="row in serviceRows"
                :key="row.item.id"
                :class="['dm-list-row', rowStateClass(row.item.status)]"
              >
                <td class="px-4 py-3.5 align-middle">
                  <div class="flex min-w-0 items-center gap-3">
                    <ServiceIcon
                      :icon="row.item.icon"
                      :icon-type="row.item.iconType"
                      :name="row.item.name"
                      :primary-url="row.primaryEndpoint?.url ?? null"
                    />
                    <div class="min-w-0">
                      <div class="flex min-w-0 items-center gap-2">
                        <p class="truncate font-semibold tracking-tight text-[var(--dm-text)]">
                          {{ row.item.name }}
                        </p>
                        <span
                          :class="[
                            'shrink-0 rounded-[var(--dm-radius-full)] px-2 py-0.5 text-xs font-medium',
                            statusToneClasses[row.item.status],
                          ]"
                        >
                          {{ statusLabels[row.item.status] }}
                        </span>
                      </div>
                      <p class="mt-1 truncate text-xs text-[var(--dm-text-subtle)]">
                        {{ row.categoryName }}
                      </p>
                      <p
                        v-if="row.item.description"
                        class="mt-1 truncate text-xs text-[var(--dm-text-subtle)]"
                      >
                        {{ row.item.description }}
                      </p>
                    </div>
                  </div>
                </td>
                <td class="px-3 py-3.5 align-middle">
                  <template v-if="row.primaryEndpoint">
                    <div class="flex items-start gap-1.5">
                      <div class="min-w-0 flex-1">
                        <a
                          class="dm-link inline-flex max-w-full items-center gap-1 truncate"
                          :href="row.primaryEndpoint.url"
                          :title="row.primaryEndpoint.url"
                          target="_blank"
                        >
                          <span class="truncate">
                            {{ row.primaryEndpoint.label
                            }}<template
                              v-if="
                                row.primaryEndpoint.label !==
                                endpointKindLabels[row.primaryEndpoint.kind]
                              "
                            >
                              · {{ endpointKindLabels[row.primaryEndpoint.kind] }}
                            </template>
                          </span>
                          <AppIcon class="h-3 w-3 shrink-0" name="arrow-up-right" />
                        </a>
                        <p
                          class="mt-1 truncate text-xs text-[var(--dm-text-subtle)]"
                          :title="row.primaryEndpoint.url"
                        >
                          {{ row.primaryEndpoint.url }}
                        </p>
                      </div>
                      <button
                        aria-label="复制主地址"
                        class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dm-radius-control)] text-[var(--dm-text-muted)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] active:scale-[0.96] motion-reduce:active:scale-100"
                        title="复制主地址"
                        type="button"
                        @click="copyEndpointUrl(row.primaryEndpoint.url)"
                      >
                        <AppIcon class="h-3.5 w-3.5" name="copy" />
                      </button>
                    </div>
                  </template>
                  <span v-else class="text-sm text-[var(--dm-text-subtle)]">未配置地址</span>
                </td>
                <td class="px-3 py-3.5 align-middle">
                  <div v-if="row.visibleTags.length > 0" class="flex flex-wrap gap-1.5">
                    <AppBadge v-for="tag in row.visibleTags" :key="tag.id">{{ tag.name }}</AppBadge>
                    <AppBadge v-if="row.hiddenTagCount > 0">+{{ row.hiddenTagCount }}</AppBadge>
                  </div>
                  <span v-else class="text-sm text-[var(--dm-text-subtle)]">无标签</span>
                </td>
                <td class="px-3 py-3.5 align-middle">
                  <p
                    :class="[
                      'truncate text-sm',
                      row.item.credentialHint
                        ? 'text-[var(--dm-text-muted)]'
                        : 'text-[var(--dm-text-subtle)]',
                    ]"
                    :title="row.item.credentialHint || '未设置凭据提示'"
                  >
                    {{ row.item.credentialHint || '未设置凭据提示' }}
                  </p>
                  <p class="mt-1 text-xs text-[var(--dm-text-subtle)]">
                    {{ row.item.endpoints.length }} 个地址
                  </p>
                </td>
                <td class="px-4 py-3.5 align-middle">
                  <div class="flex items-center justify-end gap-1 whitespace-nowrap">
                    <AppLinkButton :to="editorTo(row.item.id)" tone="ghost" size="sm">
                      <AppIcon class="mr-1 h-3.5 w-3.5" name="edit" />
                      编辑
                    </AppLinkButton>
                    <ConfirmAction
                      :message="`确认删除服务“${row.item.name}”？`"
                      size="sm"
                      @confirm="remove(row.item.id)"
                    />
                  </div>
                </td>
              </tr>
            </TransitionGroup>
          </table>
        </div>

        <TransitionGroup name="dm-list" tag="div" class="grid gap-3 xl:hidden">
          <article
            v-for="row in serviceRows"
            :key="row.item.id"
            :class="['dm-mobile-card', rowStateClass(row.item.status)]"
          >
            <div class="flex min-w-0 items-start gap-3">
              <ServiceIcon
                :icon="row.item.icon"
                :icon-type="row.item.iconType"
                :name="row.item.name"
                :primary-url="row.primaryEndpoint?.url ?? null"
                size="sm"
              />
              <div class="min-w-0">
                <div class="flex min-w-0 flex-wrap items-center gap-2">
                  <p class="truncate text-base font-semibold tracking-tight text-[var(--dm-text)]">
                    {{ row.item.name }}
                  </p>
                  <span
                    :class="[
                      'shrink-0 rounded-[var(--dm-radius-full)] px-2 py-0.5 text-[0.6875rem] font-medium',
                      statusToneClasses[row.item.status],
                    ]"
                  >
                    {{ statusLabels[row.item.status] }}
                  </span>
                </div>
                <p class="mt-1 text-sm text-[var(--dm-text-muted)]">{{ row.categoryName }}</p>
              </div>
            </div>

            <p
              v-if="row.item.description"
              class="mt-3 text-sm leading-6 text-[var(--dm-text-muted)]"
            >
              {{ row.item.description }}
            </p>

            <div class="mt-3">
              <div class="flex items-start gap-2">
                <AppIcon class="mt-1 h-4 w-4 shrink-0 text-[var(--dm-primary)]" name="link" />
                <a
                  v-if="row.primaryEndpoint"
                  :href="row.primaryEndpoint.url"
                  class="dm-link min-w-0 flex-1 break-all text-sm"
                  :title="row.primaryEndpoint.url"
                  target="_blank"
                >
                  {{ row.primaryEndpoint.label
                  }}<template
                    v-if="
                      row.primaryEndpoint.label !== endpointKindLabels[row.primaryEndpoint.kind]
                    "
                  >
                    · {{ endpointKindLabels[row.primaryEndpoint.kind] }}
                  </template>
                </a>
                <button
                  v-if="row.primaryEndpoint"
                  aria-label="复制主地址"
                  class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dm-radius-control)] text-[var(--dm-text-muted)] transition hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] active:scale-[0.96] motion-reduce:active:scale-100"
                  title="复制主地址"
                  type="button"
                  @click="copyEndpointUrl(row.primaryEndpoint.url)"
                >
                  <AppIcon class="h-3.5 w-3.5" name="copy" />
                </button>
                <p v-else class="text-sm text-[var(--dm-text-muted)]">未配置地址</p>
              </div>
            </div>

            <p
              v-if="row.item.credentialHint"
              class="mt-3 flex items-start gap-2 rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-3 py-2 text-xs leading-5 text-[var(--dm-text-muted)]"
              :title="row.item.credentialHint"
            >
              <AppIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" name="lock" />
              <span class="min-w-0 break-words">{{ row.item.credentialHint }}</span>
            </p>

            <div v-if="row.visibleTags.length > 0" class="mt-3 flex flex-wrap gap-2">
              <AppBadge v-for="tag in row.visibleTags" :key="tag.id">{{ tag.name }}</AppBadge>
              <AppBadge v-if="row.hiddenTagCount > 0">+{{ row.hiddenTagCount }}</AppBadge>
            </div>

            <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs text-[var(--dm-text-subtle)]">
                {{ row.item.endpoints.length }} 个地址
              </span>
              <div class="flex flex-wrap gap-2">
                <a
                  v-if="row.primaryEndpoint"
                  class="inline-flex min-h-10 items-center justify-center gap-1 rounded-[var(--dm-radius-control)] px-3.5 py-2 text-sm font-medium text-[var(--dm-primary)] transition hover:bg-[var(--dm-primary-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
                  :href="row.primaryEndpoint.url"
                  target="_blank"
                >
                  打开
                  <AppIcon class="h-3.5 w-3.5" name="arrow-up-right" />
                </a>
                <AppLinkButton :to="editorTo(row.item.id)" tone="ghost">
                  <AppIcon class="mr-1 h-4 w-4" name="edit" />
                  编辑
                </AppLinkButton>
                <ConfirmAction
                  :message="`确认删除服务“${row.item.name}”？`"
                  @confirm="remove(row.item.id)"
                />
              </div>
            </div>
          </article>
        </TransitionGroup>
      </section>
    </div>

    <RouterView v-slot="{ Component, route: editorRoute }">
      <component
        :is="Component"
        v-if="Component"
        :key="`${String(editorRoute.name)}:${String(editorRoute.params.id ?? '')}`"
      />
    </RouterView>
  </main>
</template>
