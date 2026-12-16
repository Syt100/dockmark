<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, type RouteLocationRaw } from 'vue-router'

import { createTag, fetchTag, updateTag } from '../api/client'
import { toChineseError } from '../api/errors'
import AppButton from '../components/AppButton.vue'
import AppIcon from '../components/AppIcon.vue'
import EditorLoadingState from '../components/EditorLoadingState.vue'
import AppInput from '../components/AppInput.vue'
import FeedbackMessage from '../components/FeedbackMessage.vue'
import ResponsiveEditorShell from '../components/ResponsiveEditorShell.vue'
import { useMinimumVisibleLoading } from '../composables/minimumVisibleLoading'
import { tagFormToInput, tagToForm } from './managementForms'

type CloseEditor = (target?: RouteLocationRaw, force?: boolean) => void

const route = useRoute()
const error = ref<string | null>(null)
const isLoading = ref(false)
const isSaving = ref(false)
const isLoadingVisible = useMinimumVisibleLoading(isLoading)
const tagId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const isEditing = computed(() => tagId.value !== null)

const form = reactive({
  name: '',
  slug: '',
})

const initialSnapshot = ref(JSON.stringify(form))
const isDirty = computed(() => JSON.stringify(form) !== initialSnapshot.value)

async function load() {
  if (!tagId.value) {
    return
  }

  isLoading.value = true
  error.value = null

  try {
    Object.assign(form, tagToForm(await fetchTag(tagId.value)))
    initialSnapshot.value = JSON.stringify(form)
  } catch (caught) {
    error.value = toChineseError(caught, '加载标签失败')
  } finally {
    isLoading.value = false
  }
}

async function submit(close: CloseEditor) {
  isSaving.value = true
  error.value = null

  try {
    const input = tagFormToInput(form)

    if (tagId.value) {
      await updateTag(tagId.value, input)
      close({ path: '/tags', query: { saved: 'updated' } }, true)
    } else {
      await createTag(input)
      close({ path: '/tags', query: { saved: 'created' } }, true)
    }
  } catch (caught) {
    error.value = toChineseError(caught, '保存标签失败')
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
    :title="isEditing ? '编辑标签' : '新建标签'"
    back-to="/tags"
  >
    <template #default="{ close }">
      <form
        id="tag-editor-form"
        class="grid gap-[var(--dm-section-gap)]"
        @submit.prevent="submit(close)"
      >
        <FeedbackMessage tone="error" :message="error" />

        <EditorLoadingState v-if="isLoadingVisible" message="正在加载标签..." variant="tag" />

        <template v-else>
          <div class="grid gap-[var(--dm-form-gap)]">
            <label class="grid gap-1 text-sm">
              <span class="dm-label">标签名称</span>
              <AppInput v-model="form.name" required />
            </label>
            <label class="grid gap-1 text-sm">
              <span class="dm-label">Slug</span>
              <AppInput v-model="form.slug" placeholder="留空则自动生成" />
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
          form="tag-editor-form"
          tone="primary"
          type="submit"
          :disabled="isSaving"
        >
          <AppIcon class="mr-1.5 h-4 w-4" name="check" />
          {{ isSaving ? '保存中...' : '保存标签' }}
        </AppButton>
      </div>
    </template>
  </ResponsiveEditorShell>
</template>
