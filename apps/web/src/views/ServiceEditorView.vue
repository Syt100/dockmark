<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, type RouteLocationRaw } from 'vue-router'

import type { Category, EndpointKind, IconType, ServiceItem, Tag } from '@dockmark/shared'

import { createItem, fetchCategories, fetchItem, fetchTags, updateItem } from '../api/client'
import { toChineseError } from '../api/errors'
import AppButton from '../components/AppButton.vue'
import AppIcon from '../components/AppIcon.vue'
import AppInput from '../components/AppInput.vue'
import AppSelect from '../components/AppSelect.vue'
import AppTextarea from '../components/AppTextarea.vue'
import EditorLoadingState from '../components/EditorLoadingState.vue'
import FeedbackMessage from '../components/FeedbackMessage.vue'
import ResponsiveEditorShell from '../components/ResponsiveEditorShell.vue'
import ServiceIconEditor from '../components/ServiceIconEditor.vue'
import { useMinimumVisibleLoading } from '../composables/minimumVisibleLoading'
import { endpointKindLabels, statusLabels } from '../ui/labels'
import { serviceFormToInput, serviceToForm, type EndpointForm } from './managementForms'

type CloseEditor = (target?: RouteLocationRaw, force?: boolean) => void

const endpointKinds: EndpointKind[] = [
  'public',
  'lan',
  'tailscale',
  'admin',
  'backup',
  'docs',
  'api',
]
const endpointTemplates: Array<{ label: string; kind: EndpointKind }> = [
  { label: '公网', kind: 'public' },
  { label: '内网', kind: 'lan' },
  { label: 'Tailscale', kind: 'tailscale' },
  { label: '管理后台', kind: 'admin' },
  { label: '文档', kind: 'docs' },
]
const route = useRoute()
const categories = ref<Category[]>([])
const tags = ref<Tag[]>([])
const selectedTagIds = ref<string[]>([])
const error = ref<string | null>(null)
const isLoading = ref(false)
const isSaving = ref(false)
const isReferenceLoading = ref(false)
const isLoadingVisible = useMinimumVisibleLoading(isLoading)
const tagQuery = ref('')
const itemId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isEditing = computed(() => itemId.value !== null)
const normalizedTagQuery = computed(() => tagQuery.value.trim().toLowerCase())
const filteredTags = computed(() => {
  const query = normalizedTagQuery.value

  if (!query) {
    return tags.value
  }

  return tags.value.filter((tag) =>
    [tag.name, tag.slug].some((value) => value.toLowerCase().includes(query)),
  )
})
const selectedTagCount = computed(() => selectedTagIds.value.length)
const returnView = computed(() => {
  const view = route.query.view

  return view === 'icons' || view === 'list' ? view : null
})
const backTo = computed(() => {
  const view = returnView.value

  return view ? `/services?view=${view}` : '/services'
})

function savedTarget(saved: 'created' | 'updated') {
  const query: Record<string, string> = { saved }

  if (returnView.value) {
    query.view = returnView.value
  }

  return { path: '/services', query }
}

const form = reactive({
  name: '',
  categoryId: '',
  description: '',
  icon: '',
  iconType: 'emoji' as IconType,
  credentialHint: '',
  note: '',
  status: 'active' as ServiceItem['status'],
  sortOrder: 0,
  endpoints: [
    {
      label: '公网',
      url: '',
      kind: 'public',
      isPrimary: true,
      sortOrder: 0,
    },
  ] as EndpointForm[],
})

function createFormSnapshot() {
  return JSON.stringify({
    name: form.name,
    categoryId: form.categoryId,
    description: form.description,
    icon: form.icon,
    iconType: form.iconType,
    credentialHint: form.credentialHint,
    note: form.note,
    status: form.status,
    sortOrder: form.sortOrder,
    endpoints: form.endpoints.map((endpoint) => ({ ...endpoint })),
    tagIds: [...selectedTagIds.value].sort(),
  })
}

const initialSnapshot = ref(createFormSnapshot())
const isDirty = computed(() => createFormSnapshot() !== initialSnapshot.value)

function applyItem(item: ServiceItem) {
  Object.assign(form, serviceToForm(item))
  selectedTagIds.value = item.tags.map((tag) => tag.id)
  initialSnapshot.value = createFormSnapshot()
}

async function load() {
  if (itemId.value) {
    isLoading.value = true
  } else {
    isReferenceLoading.value = true
  }

  error.value = null

  try {
    const [nextCategories, nextTags] = await Promise.all([fetchCategories(), fetchTags()])
    categories.value = nextCategories
    tags.value = nextTags

    if (itemId.value) {
      applyItem(await fetchItem(itemId.value))
    }
  } catch (caught) {
    error.value = toChineseError(caught, '加载服务失败')
  } finally {
    isLoading.value = false
    isReferenceLoading.value = false
  }
}

function addEndpoint() {
  addEndpointFromTemplate({ label: '访问地址', kind: 'public' })
}

function addEndpointFromTemplate(template: { label: string; kind: EndpointKind }) {
  form.endpoints.push({
    label: template.label,
    url: '',
    kind: template.kind,
    isPrimary: form.endpoints.length === 0,
    sortOrder: form.endpoints.length,
  })
}

function setPrimary(index: number) {
  form.endpoints = form.endpoints.map((endpoint, current) => ({
    ...endpoint,
    isPrimary: current === index,
  }))
}

function removeEndpoint(index: number) {
  form.endpoints.splice(index, 1)

  if (!form.endpoints.some((endpoint) => endpoint.isPrimary) && form.endpoints[0]) {
    form.endpoints[0].isPrimary = true
  }
}

async function submit(close: CloseEditor) {
  isSaving.value = true
  error.value = null

  try {
    const input = serviceFormToInput(form, selectedTagIds.value)

    if (itemId.value) {
      await updateItem(itemId.value, input)
      close(savedTarget('updated'), true)
    } else {
      await createItem(input)
      close(savedTarget('created'), true)
    }
  } catch (caught) {
    error.value = toChineseError(caught, '保存服务失败')
  } finally {
    isSaving.value = false
  }
}

onMounted(load)
</script>

<template>
  <ResponsiveEditorShell
    :dirty="isDirty"
    :saving="isSaving"
    :title="isEditing ? '编辑服务' : '新建服务'"
    :back-to="backTo"
  >
    <template #default="{ close }">
      <form
        id="service-editor-form"
        class="dm-editor-form grid gap-[var(--dm-section-gap)]"
        @submit.prevent="submit(close)"
      >
        <FeedbackMessage tone="error" :message="error" />

        <EditorLoadingState
          v-if="isLoadingVisible"
          message="正在加载服务信息..."
          variant="service"
        />

        <template v-else>
          <section class="dm-editor-section">
            <h2 class="dm-section-title flex items-center gap-2">
              <AppIcon class="h-4 w-4 text-[var(--dm-primary)]" name="services" />
              基本信息
            </h2>
            <div class="grid gap-[var(--dm-form-gap)] md:grid-cols-3">
              <label class="grid gap-1 text-sm">
                <span class="dm-label">服务名称</span>
                <AppInput v-model="form.name" required />
              </label>
              <label class="grid gap-1 text-sm">
                <span class="dm-label">分类</span>
                <AppSelect v-model="form.categoryId" :disabled="isReferenceLoading">
                  <option value="">未分类</option>
                  <option v-for="category in categories" :key="category.id" :value="category.id">
                    {{ category.name }}
                  </option>
                </AppSelect>
              </label>
              <label class="grid gap-1 text-sm">
                <span class="dm-label">状态</span>
                <AppSelect v-model="form.status">
                  <option v-for="(label, value) in statusLabels" :key="value" :value="value">
                    {{ label }}
                  </option>
                </AppSelect>
              </label>
            </div>

            <label class="grid gap-1 text-sm">
              <span class="dm-label">描述</span>
              <AppInput v-model="form.description" />
            </label>

            <div class="grid gap-2 text-sm">
              <span class="dm-label">图标</span>
              <ServiceIconEditor
                v-model:icon="form.icon"
                v-model:icon-type="form.iconType"
                :endpoints="form.endpoints"
                :name="form.name || '服务'"
              />
            </div>
          </section>

          <section class="dm-editor-section">
            <div class="grid gap-3">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <h2 class="dm-section-title flex items-center gap-2">
                  <AppIcon class="h-4 w-4 text-[var(--dm-primary)]" name="globe" />
                  访问地址
                </h2>
                <AppButton type="button" @click="addEndpoint">
                  <AppIcon class="mr-1.5 h-4 w-4" name="plus" />
                  添加地址
                </AppButton>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="mr-0.5 text-xs text-[var(--dm-text-subtle)]">快速添加</span>
                <AppButton
                  v-for="template in endpointTemplates"
                  :key="template.kind"
                  size="sm"
                  type="button"
                  tone="ghost"
                  @click="addEndpointFromTemplate(template)"
                >
                  + {{ template.label }}
                </AppButton>
              </div>
            </div>

            <TransitionGroup class="grid gap-3" name="dm-list" tag="div">
              <div
                v-for="(endpoint, index) in form.endpoints"
                :key="index"
                class="dm-editor-group grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-3 md:grid-cols-[1.75rem_minmax(4.5rem,1fr)_minmax(8rem,2fr)_minmax(5rem,1fr)_auto_auto]"
                data-endpoint-row
              >
                <span
                  aria-hidden="true"
                  class="col-start-1 row-start-4 inline-flex h-7 min-w-7 items-center justify-center justify-self-start self-center rounded-full bg-[var(--dm-surface)] px-1.5 text-xs font-semibold text-[var(--dm-text-muted)] md:col-start-1 md:row-start-1 md:h-[2.625rem] md:min-w-0 md:justify-self-stretch md:self-end md:bg-transparent md:px-0 md:text-sm"
                  data-endpoint-index
                >
                  {{ index + 1 }}
                </span>
                <label
                  class="col-span-3 col-start-1 row-start-1 grid gap-1 text-sm md:col-span-1 md:col-start-2 md:row-start-1"
                >
                  <span class="dm-label">名称</span>
                  <AppInput v-model="endpoint.label" required />
                </label>
                <label
                  class="col-span-3 col-start-1 row-start-2 grid gap-1 text-sm md:col-span-1 md:col-start-3 md:row-start-1"
                >
                  <span class="dm-label">URL</span>
                  <AppInput v-model="endpoint.url" placeholder="https://..." required />
                </label>
                <label
                  class="col-span-3 col-start-1 row-start-3 grid gap-1 text-sm md:col-span-1 md:col-start-4 md:row-start-1"
                >
                  <span class="dm-label">类型</span>
                  <AppSelect v-model="endpoint.kind">
                    <option v-for="kind in endpointKinds" :key="kind" :value="kind">
                      {{ endpointKindLabels[kind] }}
                    </option>
                  </AppSelect>
                </label>
                <label
                  :class="[
                    'col-start-2 row-start-4 inline-flex min-h-9 cursor-pointer items-center gap-2 justify-self-start whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors md:col-start-5 md:row-start-1 md:h-[2.625rem] md:text-sm',
                    endpoint.isPrimary
                      ? 'bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]'
                      : 'text-[var(--dm-text-muted)] hover:bg-[var(--dm-surface)] hover:text-[var(--dm-text)]',
                  ]"
                  data-endpoint-primary
                >
                  <input
                    class="h-4 w-4 accent-[var(--dm-primary)]"
                    :checked="endpoint.isPrimary"
                    type="radio"
                    name="primaryEndpoint"
                    @change="setPrimary(index)"
                  />
                  主地址
                </label>
                <button
                  v-if="form.endpoints.length > 1"
                  :aria-label="`移除地址 ${index + 1}`"
                  class="col-start-3 row-start-4 inline-flex h-9 w-9 items-center justify-center justify-self-end rounded-full text-[var(--dm-text-muted)] transition-colors hover:bg-[var(--dm-surface)] hover:text-[var(--dm-danger)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)] md:col-start-6 md:row-start-1 md:h-[2.625rem] md:w-[2.625rem] md:rounded-[var(--dm-radius-control)]"
                  data-endpoint-remove
                  title="移除地址"
                  type="button"
                  @click="removeEndpoint(index)"
                >
                  <AppIcon class="h-4 w-4" name="trash" />
                </button>
              </div>
            </TransitionGroup>
          </section>

          <section class="dm-editor-section">
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 class="dm-section-title flex items-center gap-2">
                <AppIcon class="h-4 w-4 text-[var(--dm-primary)]" name="tags" />
                标签
              </h2>
              <span class="text-xs text-[var(--dm-text-subtle)]">{{
                isReferenceLoading ? '正在加载标签...' : `已选 ${selectedTagCount} 个`
              }}</span>
            </div>
            <AppInput
              v-if="tags.length > 8"
              v-model="tagQuery"
              aria-label="搜索标签"
              placeholder="搜索标签"
              type="search"
            />
            <div v-if="tags.length > 0" class="flex flex-wrap gap-2">
              <label
                v-for="tag in filteredTags"
                :key="tag.id"
                :class="[
                  'flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-sm transition-colors',
                  selectedTagIds.includes(tag.id)
                    ? 'bg-[var(--dm-primary-soft)] font-medium text-[var(--dm-primary)]'
                    : 'bg-[var(--dm-surface-muted)] text-[var(--dm-text-muted)] hover:text-[var(--dm-text)]',
                ]"
              >
                <input
                  v-model="selectedTagIds"
                  class="h-4 w-4 accent-[var(--dm-primary)]"
                  :value="tag.id"
                  type="checkbox"
                />
                {{ tag.name }}
              </label>
              <p v-if="filteredTags.length === 0" class="text-sm text-[var(--dm-text-muted)]">
                没有匹配的标签。
              </p>
            </div>
            <p
              v-else
              class="rounded-[var(--dm-radius-surface)] bg-[var(--dm-surface-muted)] p-3 text-sm text-[var(--dm-text-muted)]"
            >
              {{ isReferenceLoading ? '标签加载中...' : '还没有标签。' }}
            </p>
          </section>

          <section class="dm-editor-section">
            <h2 class="dm-section-title flex items-center gap-2">
              <AppIcon class="h-4 w-4 text-[var(--dm-primary)]" name="lock" />
              凭据提示与备注
            </h2>
            <label class="grid gap-1 text-sm">
              <span class="dm-label">Vaultwarden 搜索提示</span>
              <AppInput v-model="form.credentialHint" placeholder="例如：Vaultwarden 搜 Immich" />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="dm-label">备注</span>
              <AppTextarea v-model="form.note" />
            </label>
          </section>
        </template>
      </form>
    </template>
    <template #actions="{ close }">
      <div
        v-if="!isLoadingVisible"
        class="grid grid-cols-2 gap-2 sm:flex sm:flex-row sm:justify-end"
      >
        <AppButton class="w-full sm:w-auto" :disabled="isSaving" type="button" @click="close()">
          取消
        </AppButton>
        <AppButton
          class="w-full sm:w-auto"
          form="service-editor-form"
          tone="primary"
          type="submit"
          :disabled="isSaving"
        >
          <AppIcon class="mr-1.5 h-4 w-4" name="check" />
          {{ isSaving ? '保存中...' : '保存服务' }}
        </AppButton>
      </div>
    </template>
  </ResponsiveEditorShell>
</template>
