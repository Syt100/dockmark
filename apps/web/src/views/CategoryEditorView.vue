<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, type RouteLocationRaw } from 'vue-router'

import { createCategory, fetchCategory, updateCategory } from '../api/client'
import { toChineseError } from '../api/errors'
import AppButton from '../components/AppButton.vue'
import AppIcon from '../components/AppIcon.vue'
import EditorLoadingState from '../components/EditorLoadingState.vue'
import AppInput from '../components/AppInput.vue'
import FeedbackMessage from '../components/FeedbackMessage.vue'
import ResponsiveEditorShell from '../components/ResponsiveEditorShell.vue'
import { useMinimumVisibleLoading } from '../composables/minimumVisibleLoading'
import { categoryFormToInput, categoryToForm } from './managementForms'

type CloseEditor = (target?: RouteLocationRaw, force?: boolean) => void

const route = useRoute()
const error = ref<string | null>(null)
const isLoading = ref(false)
const isSaving = ref(false)
const isLoadingVisible = useMinimumVisibleLoading(isLoading)
const categoryId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isEditing = computed(() => categoryId.value !== null)

const form = reactive({
  name: '',
  slug: '',
  icon: '',
  color: '',
  sortOrder: 0,
})

const initialSnapshot = ref(JSON.stringify(form))
const isDirty = computed(() => JSON.stringify(form) !== initialSnapshot.value)

async function load() {
  if (!categoryId.value) {
    return
  }

  isLoading.value = true
  error.value = null

  try {
    Object.assign(form, categoryToForm(await fetchCategory(categoryId.value)))
    initialSnapshot.value = JSON.stringify(form)
  } catch (caught) {
    error.value = toChineseError(caught, '加载分类失败')
  } finally {
    isLoading.value = false
  }
}

async function submit(close: CloseEditor) {
  isSaving.value = true
  error.value = null

  try {
    const input = categoryFormToInput(form)

    if (categoryId.value) {
      await updateCategory(categoryId.value, input)
      close({ path: '/categories', query: { saved: 'updated' } }, true)
    } else {
      await createCategory(input)
      close({ path: '/categories', query: { saved: 'created' } }, true)
    }
  } catch (caught) {
    error.value = toChineseError(caught, '保存分类失败')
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
    :title="isEditing ? '编辑分类' : '新建分类'"
    back-to="/categories"
  >
    <template #default="{ close }">
      <form
        id="category-editor-form"
        class="grid gap-[var(--dm-section-gap)]"
        @submit.prevent="submit(close)"
      >
        <FeedbackMessage tone="error" :message="error" />

        <EditorLoadingState v-if="isLoadingVisible" message="正在加载分类..." variant="category" />

        <template v-else>
          <div class="grid gap-[var(--dm-form-gap)] md:grid-cols-2">
            <label class="grid gap-1 text-sm">
              <span class="dm-label">分类名称</span>
              <AppInput v-model="form.name" required />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="dm-label">Slug</span>
              <AppInput v-model="form.slug" placeholder="留空则自动生成" />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="dm-label">图标</span>
              <AppInput v-model="form.icon" placeholder="例如 🧰" />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="dm-label">颜色</span>
              <AppInput v-model="form.color" placeholder="#2563eb" />
            </label>
            <label class="grid gap-1 text-sm md:col-span-2">
              <span class="dm-label">排序</span>
              <AppInput v-model="form.sortOrder" type="number" />
            </label>
          </div>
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
          form="category-editor-form"
          tone="primary"
          type="submit"
          :disabled="isSaving"
        >
          <AppIcon class="mr-1.5 h-4 w-4" name="check" />
          {{ isSaving ? '保存中...' : '保存分类' }}
        </AppButton>
      </div>
    </template>
  </ResponsiveEditorShell>
</template>
