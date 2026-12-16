<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import type { Category } from '@dockmark/shared'

import { deleteCategory, fetchCategories } from '../api/client'
import AppBadge from '../components/AppBadge.vue'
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
  records: categories,
  error,
  feedback,
  isLoading,
  isRefreshing,
  load,
  applySavedFlash,
  remove,
} = useManagementList<Category>({
  loadRecords: fetchCategories,
  deleteRecord: deleteCategory,
  loadErrorMessage: '加载分类失败',
  deleteErrorMessage: '删除分类失败',
  deleteSuccessMessage: '分类已删除',
  savedMessages: {
    created: '分类已创建',
    updated: '分类已保存',
  },
})
const hasEditor = computed(() => route.name === 'category-new' || route.name === 'category-edit')
const filteredCategories = computed(() =>
  categories.value.filter((category) =>
    matchesSearchQuery(query.value, [
      category.name,
      category.slug,
      category.icon,
      category.color,
      String(category.sortOrder),
    ]),
  ),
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
      <PageHeader title="分类" description="用分类组织首页服务入口，排序值越小越靠前。">
        <template #actions>
          <RefreshIndicator :active="isRefreshing" />
          <AppLinkButton to="/categories/new" tone="primary">
            <AppIcon class="mr-1.5 h-4 w-4" name="plus" />
            新建分类
          </AppLinkButton>
        </template>
      </PageHeader>

      <FeedbackMessage tone="success" :message="feedback" />
      <FeedbackMessage tone="error" :message="error" />

      <section class="md:max-w-sm">
        <SearchInput
          v-model="query"
          label="搜索分类"
          name="categories-search"
          placeholder="搜索分类、Slug 或颜色"
          shortcut
        />
      </section>

      <ListLoadingSkeleton v-if="isLoading" label="正在加载分类..." />

      <section
        v-else-if="categories.length === 0"
        class="dm-surface flex flex-col items-center px-6 py-14 text-center"
      >
        <span
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
        >
          <AppIcon class="h-6 w-6" name="categories" />
        </span>
        <p class="mt-4 text-base font-semibold text-[var(--dm-text)]">还没有分类</p>
        <p class="mt-1 max-w-sm text-sm leading-6 text-[var(--dm-text-muted)]">
          创建分类后，服务可以按区域、用途或系统分组。
        </p>
        <AppLinkButton class="mt-5" to="/categories/new" tone="primary">
          <AppIcon class="mr-1.5 h-4 w-4" name="plus" />
          新建分类
        </AppLinkButton>
      </section>

      <section
        v-else-if="filteredCategories.length === 0"
        class="dm-surface flex flex-col items-center px-6 py-14 text-center"
      >
        <span
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
        >
          <AppIcon class="h-6 w-6" name="search" />
        </span>
        <p class="mt-4 text-base font-semibold text-[var(--dm-text)]">没有符合搜索条件的分类</p>
        <p class="mt-1 max-w-sm text-sm leading-6 text-[var(--dm-text-muted)]">
          清空搜索或换一个关键词试试。
        </p>
      </section>

      <section v-else>
        <div class="dm-list-shell hidden md:block">
          <div
            class="dm-list-head grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_8rem_10rem] px-4 py-3.5 text-[0.6875rem] font-medium uppercase tracking-wider"
          >
            <span>分类</span>
            <span>Slug</span>
            <span>排序</span>
            <span class="text-right">操作</span>
          </div>
          <TransitionGroup name="dm-list" tag="div" class="divide-y divide-[var(--dm-border)]">
            <article
              v-for="category in filteredCategories"
              :key="category.id"
              class="dm-list-row grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_8rem_10rem] items-center px-4 py-3.5"
            >
              <div class="flex min-w-0 items-center gap-3">
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-[var(--dm-primary-soft)] text-lg font-semibold leading-none text-[var(--dm-primary)] ring-1 ring-inset ring-[var(--dm-border)]"
                >
                  {{ category.icon || '•' }}
                </span>
                <div class="min-w-0">
                  <p class="truncate font-semibold tracking-tight text-[var(--dm-text)]">
                    {{ category.name }}
                  </p>
                  <p
                    v-if="category.color"
                    class="mt-1 truncate text-xs text-[var(--dm-text-subtle)]"
                  >
                    {{ category.color }}
                  </p>
                </div>
              </div>
              <p class="truncate text-sm text-[var(--dm-text-muted)]">{{ category.slug }}</p>
              <p class="text-sm text-[var(--dm-text-muted)]">{{ category.sortOrder }}</p>
              <div class="flex items-center justify-end gap-1">
                <AppLinkButton :to="`/categories/${category.id}/edit`" tone="ghost">
                  <AppIcon class="mr-1 h-3.5 w-3.5" name="edit" />
                  编辑
                </AppLinkButton>
                <ConfirmAction
                  :message="`确认删除分类“${category.name}”？服务会变为未分类。`"
                  @confirm="remove(category.id)"
                />
              </div>
            </article>
          </TransitionGroup>
        </div>

        <TransitionGroup name="dm-list" tag="div" class="grid gap-3 md:hidden">
          <article v-for="category in filteredCategories" :key="category.id" class="dm-mobile-card">
            <div class="flex min-w-0 items-start gap-3">
              <span
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.9rem] bg-[var(--dm-primary-soft)] text-xl leading-none text-[var(--dm-primary)] ring-1 ring-inset ring-[var(--dm-border)]"
              >
                {{ category.icon || '•' }}
              </span>
              <div class="min-w-0">
                <p class="truncate text-base font-semibold tracking-tight text-[var(--dm-text)]">
                  {{ category.name }}
                </p>
                <p class="mt-1 break-all text-sm text-[var(--dm-text-muted)]">
                  {{ category.slug }}
                </p>
                <div class="mt-3 flex flex-wrap gap-1.5">
                  <AppBadge>排序 {{ category.sortOrder }}</AppBadge>
                  <AppBadge v-if="category.color">{{ category.color }}</AppBadge>
                </div>
              </div>
            </div>
            <div class="mt-4 flex flex-wrap gap-2 border-t border-[var(--dm-border)] pt-3">
              <AppLinkButton :to="`/categories/${category.id}/edit`" tone="ghost">
                <AppIcon class="mr-1 h-4 w-4" name="edit" />
                编辑
              </AppLinkButton>
              <ConfirmAction
                :message="`确认删除分类“${category.name}”？服务会变为未分类。`"
                @confirm="remove(category.id)"
              />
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
