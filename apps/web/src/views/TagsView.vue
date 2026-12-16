<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import type { Tag } from '@dockmark/shared'

import { deleteTag, fetchTags } from '../api/client'
import AppIcon from '../components/AppIcon.vue'
import AppLinkButton from '../components/AppLinkButton.vue'
import ConfirmAction from '../components/ConfirmAction.vue'
import FeedbackMessage from '../components/FeedbackMessage.vue'
import ListLoadingSkeleton from '../components/ListLoadingSkeleton.vue'
import PageHeader from '../components/PageHeader.vue'
import RefreshIndicator from '../components/RefreshIndicator.vue'
import SearchInput from '../components/SearchInput.vue'
import { useManagementList } from '../composables/managementList'
import { matchesSearchQuery } from '../ui/search'

const route = useRoute()
const query = ref('')
const {
  records: tags,
  error,
  feedback,
  isLoading,
  isRefreshing,
  load,
  applySavedFlash,
  remove,
} = useManagementList<Tag>({
  loadRecords: fetchTags,
  deleteRecord: deleteTag,
  loadErrorMessage: '加载标签失败',
  deleteErrorMessage: '删除标签失败',
  deleteSuccessMessage: '标签已删除',
  savedMessages: {
    created: '标签已创建',
    updated: '标签已保存',
  },
})
const hasEditor = computed(() => route.name === 'tag-new' || route.name === 'tag-edit')
const filteredTags = computed(() =>
  tags.value.filter((tag) => matchesSearchQuery(query.value, [tag.name, tag.slug])),
)

onMounted(() => {
  applySavedFlash(route.query.saved)
  void load()
})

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
      <PageHeader title="标签" description="用标签补充分组维度，便于搜索服务用途、位置和访问方式。">
        <template #actions>
          <RefreshIndicator :active="isRefreshing" />
          <AppLinkButton to="/tags/new" tone="primary">
            <AppIcon class="mr-1.5 h-4 w-4" name="plus" />
            新建标签
          </AppLinkButton>
        </template>
      </PageHeader>

      <FeedbackMessage tone="success" :message="feedback" />
      <FeedbackMessage tone="error" :message="error" />

      <section class="md:max-w-sm">
        <SearchInput
          v-model="query"
          label="搜索标签"
          name="tags-search"
          placeholder="搜索标签或 Slug"
          shortcut
        />
      </section>

      <ListLoadingSkeleton v-if="isLoading" label="正在加载标签..." />

      <section
        v-else-if="tags.length === 0"
        class="dm-surface flex flex-col items-center px-6 py-14 text-center"
      >
        <span
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
        >
          <AppIcon class="h-6 w-6" name="tags" />
        </span>
        <p class="mt-4 text-base font-semibold text-[var(--dm-text)]">还没有标签</p>
        <p class="mt-1 max-w-sm text-sm leading-6 text-[var(--dm-text-muted)]">
          标签适合标记媒体、监控、内网、生产等服务属性。
        </p>
        <AppLinkButton class="mt-5" to="/tags/new" tone="primary">
          <AppIcon class="mr-1.5 h-4 w-4" name="plus" />
          新建标签
        </AppLinkButton>
      </section>

      <section
        v-else-if="filteredTags.length === 0"
        class="dm-surface flex flex-col items-center px-6 py-14 text-center"
      >
        <span
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
        >
          <AppIcon class="h-6 w-6" name="search" />
        </span>
        <p class="mt-4 text-base font-semibold text-[var(--dm-text)]">没有符合搜索条件的标签</p>
        <p class="mt-1 max-w-sm text-sm leading-6 text-[var(--dm-text-muted)]">
          清空搜索或换一个关键词试试。
        </p>
      </section>

      <section v-else>
        <div class="dm-list-shell hidden md:block">
          <div
            class="dm-list-head grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem] px-4 py-3.5 text-[0.6875rem] font-medium uppercase tracking-wider"
          >
            <span>标签</span>
            <span>Slug</span>
            <span class="text-right">操作</span>
          </div>
          <TransitionGroup name="dm-list" tag="div" class="divide-y divide-[var(--dm-border)]">
            <article
              v-for="tag in filteredTags"
              :key="tag.id"
              class="dm-list-row grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem] items-center px-4 py-3.5"
            >
              <div class="flex min-w-0 items-center gap-2.5">
                <span
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.7rem] bg-[var(--dm-surface-muted)] text-[var(--dm-primary)] ring-1 ring-inset ring-[var(--dm-border)]"
                >
                  <AppIcon class="h-4 w-4" name="tags" />
                </span>
                <p class="truncate font-semibold tracking-tight text-[var(--dm-text)]">
                  {{ tag.name }}
                </p>
              </div>
              <p class="truncate text-sm text-[var(--dm-text-muted)]">{{ tag.slug }}</p>
              <div class="flex items-center justify-end gap-1">
                <AppLinkButton :to="`/tags/${tag.id}/edit`" tone="ghost">
                  <AppIcon class="mr-1 h-3.5 w-3.5" name="edit" />
                  编辑
                </AppLinkButton>
                <ConfirmAction :message="`确认删除标签“${tag.name}”？`" @confirm="remove(tag.id)" />
              </div>
            </article>
          </TransitionGroup>
        </div>

        <TransitionGroup name="dm-list" tag="div" class="grid gap-3 md:hidden">
          <article v-for="tag in filteredTags" :key="tag.id" class="dm-mobile-card">
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-[var(--dm-primary-soft)] text-[var(--dm-primary)] ring-1 ring-inset ring-[var(--dm-border)]"
              >
                <AppIcon class="h-4 w-4" name="tags" />
              </span>
              <div class="min-w-0">
                <p class="truncate text-base font-semibold tracking-tight text-[var(--dm-text)]">
                  {{ tag.name }}
                </p>
                <p class="mt-0.5 break-all text-sm text-[var(--dm-text-muted)]">{{ tag.slug }}</p>
              </div>
            </div>
            <div class="mt-4 flex flex-wrap gap-2 border-t border-[var(--dm-border)] pt-3">
              <AppLinkButton :to="`/tags/${tag.id}/edit`" tone="ghost">
                <AppIcon class="mr-1 h-4 w-4" name="edit" />
                编辑
              </AppLinkButton>
              <ConfirmAction :message="`确认删除标签“${tag.name}”？`" @confirm="remove(tag.id)" />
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
