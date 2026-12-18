<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  importLimits,
  managedExportLimits,
  summarizeImportDocument,
  validateImportLimits,
  type DockmarkPortableExportDocument,
  type DockmarkImportMode,
  type ImportIssue,
  type ImportPreviewResponse,
} from '@dockmark/shared'

import {
  ApiError,
  exportDockmarkData,
  importDockmarkData,
  previewDockmarkImport,
} from '../api/client'
import { toChineseError } from '../api/errors'
import AppButton from '../components/AppButton.vue'
import AppIcon from '../components/AppIcon.vue'
import AppLinkButton from '../components/AppLinkButton.vue'
import FeedbackMessage from '../components/FeedbackMessage.vue'
import PageHeader from '../components/PageHeader.vue'

const importModes: Array<{
  value: DockmarkImportMode
  label: string
  description: string
}> = [
  {
    value: 'additive',
    label: '追加导入',
    description: '只追加新记录；如发现冲突会停止，不写入数据。',
  },
  {
    value: 'additiveSkipConflicts',
    label: '跳过冲突导入',
    description: '自动跳过冲突记录，只导入安全的新记录。',
  },
  {
    value: 'replaceAll',
    label: '替换全部',
    description: '清空当前服务导航数据后恢复文件内容。',
  },
]

const mode = ref<DockmarkImportMode>('additive')
const document = ref<unknown>(null)
const fileName = ref('')
const preview = ref<ImportPreviewResponse | null>(null)
const previewSnapshot = ref<{
  document: unknown
  mode: DockmarkImportMode
  fileVersion: number
  preview: ImportPreviewResponse
} | null>(null)
const fileVersion = ref(0)
const error = ref<string | null>(null)
const feedback = ref<string | null>(null)
const resultDetails = ref<ImportPreviewResponse['details'] | null>(null)
const exportingMode = ref<'full' | 'records' | null>(null)
const isExporting = computed(() => exportingMode.value !== null)
const isPreviewing = ref(false)
const isImporting = ref(false)
const isDragging = ref(false)
const replaceAllConfirmation = ref('')
let dragDepth = 0
let previewRequestId = 0

const previewIsCurrent = computed(() => {
  const snapshot = previewSnapshot.value

  return (
    snapshot !== null &&
    preview.value === snapshot.preview &&
    document.value === snapshot.document &&
    mode.value === snapshot.mode &&
    fileVersion.value === snapshot.fileVersion
  )
})

const canImport = computed(
  () =>
    document.value !== null &&
    previewIsCurrent.value &&
    preview.value?.ok === true &&
    !isImporting.value &&
    (mode.value !== 'replaceAll' || replaceAllConfirmation.value.trim() === '替换全部'),
)
const summary = computed(() => preview.value?.summary ?? null)
const importableSummary = computed(() => preview.value?.importable ?? null)
const skippedSummary = computed(() => preview.value?.skipped ?? null)
const currentSummary = computed(() => preview.value?.currentSummary ?? null)
const modeLabel = computed(() => {
  if (preview.value?.mode === 'replaceAll') return '替换全部'
  if (preview.value?.mode === 'additiveSkipConflicts') return '跳过冲突导入'
  return '追加导入'
})
const importConfirmationText = computed(() => {
  if (!preview.value?.ok) return ''
  if (mode.value === 'replaceAll') {
    return `确认后会替换当前数据，并导入 ${summary.value?.items ?? 0} 个服务。`
  }
  if (mode.value === 'additiveSkipConflicts') {
    return `确认后会导入 ${importableSummary.value?.items ?? 0} 个服务，跳过 ${skippedSummary.value?.items ?? 0} 个服务。`
  }
  return `确认后会追加导入 ${summary.value?.items ?? 0} 个服务。`
})
const hasImportableDetails = computed(
  () =>
    (preview.value?.details?.importable.categories.length ?? 0) > 0 ||
    (preview.value?.details?.importable.tags.length ?? 0) > 0 ||
    (preview.value?.details?.importable.items.length ?? 0) > 0,
)
const hasSkippedDetails = computed(
  () =>
    (preview.value?.details?.skipped.categories.length ?? 0) > 0 ||
    (preview.value?.details?.skipped.tags.length ?? 0) > 0 ||
    (preview.value?.details?.skipped.items.length ?? 0) > 0,
)
const groupedIssues = computed(() => {
  const groups: Array<{
    key: ImportIssue['entityType']
    label: string
    issues: ImportIssue[]
  }> = [
    { key: 'document', label: '文件问题', issues: [] },
    { key: 'category', label: '分类冲突', issues: [] },
    { key: 'tag', label: '标签冲突', issues: [] },
    { key: 'item', label: '服务冲突', issues: [] },
    { key: 'endpoint', label: '地址冲突', issues: [] },
  ]
  const byKey = new Map(groups.map((group) => [group.key, group]))

  for (const issue of preview.value?.issues ?? []) {
    byKey.get(issue.entityType)?.issues.push(issue)
  }

  if ((preview.value?.issues.length ?? 0) === 0) {
    for (const message of preview.value?.errors ?? []) {
      byKey.get('document')?.issues.push({
        severity: 'error',
        kind: 'validation',
        entityType: 'document',
        message,
      })
    }
  }

  return groups.filter((group) => group.issues.length > 0)
})
const canSkipConflicts = computed(
  () =>
    previewIsCurrent.value &&
    preview.value?.mode === 'additive' &&
    preview.value.ok === false &&
    (preview.value.issues ?? []).some((issue) => issue.kind === 'conflict') &&
    !(preview.value.issues ?? []).some(
      (issue) => issue.severity === 'error' && issue.kind !== 'conflict',
    ),
)

function invalidatePreview() {
  previewRequestId += 1
  preview.value = null
  previewSnapshot.value = null
  isPreviewing.value = false
  replaceAllConfirmation.value = ''
}

function resetPreview() {
  invalidatePreview()
  feedback.value = null
  resultDetails.value = null
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${bytes / (1024 * 1024)} MiB`
  if (bytes >= 1024) return `${bytes / 1024} KiB`
  return `${bytes} B`
}

const fullExportLimitText = computed(
  () =>
    `完整备份：JSON 最大 ${formatBytes(managedExportLimits.maxJsonBytes)}，托管图标最多 ${managedExportLimits.maxAssets} 个、合计 ${formatBytes(managedExportLimits.maxTotalAssetBytes)}`,
)
const recordsExportLimitText = computed(
  () =>
    `纯记录备份：JSON 最大 ${formatBytes(importLimits.maxJsonBytes)}，分类最多 ${importLimits.maxCategories} 个、标签最多 ${importLimits.maxTags} 个、服务最多 ${importLimits.maxItems} 个、地址最多 ${importLimits.maxEndpoints} 个`,
)

function downloadJson(payload: DockmarkPortableExportDocument, includeAssets: boolean) {
  const blob = new Blob([JSON.stringify(payload)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = window.document.createElement('a')
  link.href = url
  const rawOnly =
    payload.schemaVersion === 1 &&
    validateImportLimits({
      byteLength: blob.size,
      summary: summarizeImportDocument(payload),
    }).length > 0
  const prefix = rawOnly
    ? 'dockmark-raw'
    : includeAssets
      ? 'dockmark-export'
      : 'dockmark-records-export'
  link.download = `${prefix}-${payload.generatedAt.slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(url)
  return rawOnly
}

async function exportData(includeAssets = true) {
  exportingMode.value = includeAssets ? 'full' : 'records'
  error.value = null
  feedback.value = null
  resultDetails.value = null

  try {
    const rawOnly = downloadJson(await exportDockmarkData({ includeAssets }), includeAssets)
    if (rawOnly) {
      error.value =
        '已下载全部原始数据，但超出单次导入限制，无法直接恢复。请保留原文件，分批整理后再导入。'
      return
    }
    feedback.value = includeAssets
      ? '导出文件已准备下载'
      : '纯记录导出文件已准备下载（不含托管图标）'
  } catch (caught) {
    const isValidation = caught instanceof ApiError && caught.code === 'validation_failed'
    const message = isValidation ? caught.message : toChineseError(caught, '导出失败')
    error.value =
      includeAssets && isValidation
        ? `${message}。如因托管图标超出限制，可使用“导出纯记录（不含托管图标）”备份服务导航记录`
        : message
  } finally {
    exportingMode.value = null
  }
}

async function loadFile(file: File | null) {
  const version = ++fileVersion.value
  resetPreview()
  error.value = null
  document.value = null
  fileName.value = file?.name ?? ''

  if (!file) {
    return
  }

  try {
    const parsed = JSON.parse(await file.text())

    if (version !== fileVersion.value) {
      return
    }

    document.value = parsed
  } catch {
    if (version !== fileVersion.value) {
      return
    }

    error.value = '导入文件必须是有效 JSON'
  }
}

async function readFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''

  if (isImporting.value) {
    return
  }

  await loadFile(file)
}

function handleDragEnter() {
  if (isImporting.value) {
    return
  }

  dragDepth += 1
  isDragging.value = true
}

function handleDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    isDragging.value = false
  }
}

async function handleDrop(event: DragEvent) {
  if (isImporting.value) {
    return
  }

  dragDepth = 0
  isDragging.value = false
  await loadFile(event.dataTransfer?.files?.[0] ?? null)
}

async function previewImport() {
  if (isImporting.value) {
    return
  }

  if (document.value === null) {
    error.value = '请先选择 JSON 文件'
    return
  }

  const requestId = ++previewRequestId
  const version = fileVersion.value
  const snapshotDocument = document.value
  const snapshotMode = mode.value
  isPreviewing.value = true
  error.value = null
  feedback.value = null
  preview.value = null
  previewSnapshot.value = null
  replaceAllConfirmation.value = ''

  try {
    const result = await previewDockmarkImport(snapshotMode, snapshotDocument)

    if (
      requestId !== previewRequestId ||
      version !== fileVersion.value ||
      document.value !== snapshotDocument ||
      mode.value !== snapshotMode
    ) {
      return
    }

    preview.value = result
    previewSnapshot.value = {
      document: snapshotDocument,
      mode: snapshotMode,
      fileVersion: version,
      preview: result,
    }
  } catch (caught) {
    if (
      requestId !== previewRequestId ||
      version !== fileVersion.value ||
      document.value !== snapshotDocument ||
      mode.value !== snapshotMode
    ) {
      return
    }

    error.value = toChineseError(caught, '预检失败')
  } finally {
    if (requestId === previewRequestId) {
      isPreviewing.value = false
    }
  }
}

async function previewSkipConflicts() {
  if (isImporting.value) {
    return
  }

  mode.value = 'additiveSkipConflicts'
  await previewImport()
}

async function executeImport() {
  if (!canImport.value) {
    return
  }

  const snapshot = previewSnapshot.value
  if (!snapshot) {
    return
  }

  dragDepth = 0
  isDragging.value = false
  isImporting.value = true
  error.value = null
  feedback.value = null

  try {
    const result = await importDockmarkData(snapshot.mode, snapshot.document)
    feedback.value = `导入完成：${result.imported.items} 个服务，${result.imported.endpoints} 个地址`
    resultDetails.value = result.details ?? null
    fileVersion.value += 1
    invalidatePreview()
    document.value = null
    fileName.value = ''
  } catch (caught) {
    error.value = toChineseError(caught, '导入失败')
  } finally {
    isImporting.value = false
  }
}
</script>

<template>
  <main class="dm-page-grid">
    <PageHeader title="导入 / 导出" description="备份、恢复或迁移 Dockmark 服务导航数据。" />

    <FeedbackMessage tone="success" :message="feedback" />
    <FeedbackMessage tone="error" :message="error" />

    <section v-if="resultDetails" class="dm-form-section">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="dm-section-title">导入结果</h2>
          <p class="mt-1 text-sm text-[var(--dm-text-muted)]">
            已导入 {{ resultDetails.importable.categories.length }} 个分类、{{
              resultDetails.importable.tags.length
            }}
            个标签、{{ resultDetails.importable.items.length }} 个服务。
          </p>
        </div>
        <AppLinkButton to="/services" tone="primary">
          查看服务
          <AppIcon class="ml-1 h-3.5 w-3.5" name="arrow-up-right" />
        </AppLinkButton>
      </div>
      <div v-if="resultDetails.importable.items.length > 0" class="mt-1">
        <h3 class="text-sm font-medium text-[var(--dm-text)]">已导入服务</h3>
        <div class="mt-2 flex flex-wrap gap-2">
          <span
            v-for="item in resultDetails.importable.items"
            :key="item.id"
            class="rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-2 py-1 text-sm text-[var(--dm-text-muted)]"
          >
            {{ item.name }}
          </span>
        </div>
      </div>
    </section>

    <section class="dm-form-section">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-start gap-3">
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dm-radius-control)] bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
          >
            <AppIcon class="h-5 w-5" name="download" />
          </span>
          <div>
            <h2 class="dm-section-title">导出 JSON</h2>
            <p class="mt-1 text-sm leading-6 text-[var(--dm-text-muted)]">
              完整备份包含分类、标签、服务、地址、标签关系和托管图标，不包含登录凭据或会话数据。
            </p>
          </div>
        </div>
        <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <AppButton
            class="w-full sm:w-auto"
            type="button"
            tone="primary"
            :disabled="isExporting"
            @click="exportData()"
          >
            <AppIcon class="mr-1.5 h-4 w-4" name="download" />
            {{ exportingMode === 'full' ? '导出中...' : '下载备份' }}
          </AppButton>
          <AppButton
            class="w-full sm:w-auto"
            type="button"
            :disabled="isExporting"
            @click="exportData(false)"
          >
            <AppIcon class="mr-1.5 h-4 w-4" name="download" />
            {{ exportingMode === 'records' ? '导出中...' : '导出纯记录（不含托管图标）' }}
          </AppButton>
        </div>
      </div>
      <div
        class="mt-4 grid gap-1 rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface-muted)] px-3 py-2.5 text-xs leading-5 text-[var(--dm-text-muted)]"
        data-export-limits
      >
        <p>{{ fullExportLimitText }}</p>
        <p>{{ recordsExportLimitText }}</p>
        <p>
          两种备份的记录部分均受纯记录上限约束。无托管图标时，默认导出仍可下载超限的原始数据，但无法直接恢复。不会静默截断记录，也不会在完整备份中省略托管图标。纯记录导出会把托管图标服务恢复为
          Favicon 回退模式。
        </p>
      </div>
    </section>

    <section class="dm-form-section">
      <div class="flex items-start gap-3">
        <span
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dm-radius-control)] bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
        >
          <AppIcon class="h-5 w-5" name="upload" />
        </span>
        <div>
          <h2 class="dm-section-title">导入 JSON</h2>
          <p class="mt-1 text-sm leading-6 text-[var(--dm-text-muted)]">
            按步骤选择文件、设置模式、预检并确认，确认后才会写入数据。
          </p>
        </div>
      </div>

      <ol class="grid gap-3">
        <li
          class="rounded-[var(--dm-radius-surface)] border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4"
        >
          <div class="flex items-center gap-3">
            <span
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-xs font-semibold text-[var(--dm-primary)]"
            >
              1
            </span>
            <h3 class="text-sm font-semibold text-[var(--dm-text)]">选择备份文件</h3>
          </div>
          <label
            :class="[
              'mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--dm-radius-surface)] border border-dashed px-4 py-6 text-center transition focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--dm-focus)]',
              isImporting
                ? 'pointer-events-none cursor-not-allowed opacity-60'
                : isDragging
                  ? 'border-[var(--dm-primary)] bg-[var(--dm-primary-soft)]'
                  : 'border-[var(--dm-border-strong)] bg-[var(--dm-surface-muted)] hover:border-[var(--dm-primary)] hover:bg-[var(--dm-primary-soft)]',
            ]"
            data-import-dropzone
            @dragenter.prevent="handleDragEnter"
            @dragover.prevent
            @dragleave.prevent="handleDragLeave"
            @drop.prevent="handleDrop"
          >
            <input
              class="sr-only"
              accept="application/json,.json"
              :disabled="isImporting"
              type="file"
              @change="readFile"
            />
            <span
              class="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-[var(--dm-primary)]"
            >
              <AppIcon class="h-5 w-5" name="upload" />
            </span>
            <span class="text-sm font-medium text-[var(--dm-text)]">
              {{ fileName ? '重新选择 JSON 文件' : '点击选择或拖拽 JSON 文件' }}
            </span>
            <span class="text-xs leading-5 text-[var(--dm-text-muted)]">
              支持 Dockmark 导出的 JSON 备份
            </span>
          </label>
          <p
            v-if="fileName"
            class="mt-2 flex items-center gap-1.5 text-sm text-[var(--dm-text-muted)]"
          >
            <AppIcon class="h-4 w-4 shrink-0" name="check" />
            <span class="min-w-0 truncate">已选择：{{ fileName }}</span>
          </p>
        </li>

        <li
          class="rounded-[var(--dm-radius-surface)] border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4"
        >
          <div class="flex items-center gap-3">
            <span
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-xs font-semibold text-[var(--dm-primary)]"
            >
              2
            </span>
            <h3 class="text-sm font-semibold text-[var(--dm-text)]">选择导入模式</h3>
          </div>
          <fieldset class="mt-3 grid gap-2 sm:grid-cols-3">
            <legend class="sr-only">导入模式</legend>
            <label
              v-for="option in importModes"
              :key="option.value"
              :class="[
                'flex cursor-pointer items-start gap-2.5 rounded-[var(--dm-radius-control)] border p-3 text-sm transition',
                isImporting ? 'cursor-not-allowed opacity-60' : '',
                mode === option.value
                  ? 'border-[var(--dm-primary)] bg-[var(--dm-primary-soft)]'
                  : 'border-[var(--dm-border)] bg-[var(--dm-surface)] hover:bg-[var(--dm-surface-muted)]',
              ]"
            >
              <input
                v-model="mode"
                class="mt-0.5 h-4 w-4 shrink-0 accent-[var(--dm-primary)]"
                :disabled="isImporting"
                name="import-mode"
                type="radio"
                :value="option.value"
                @change="resetPreview"
              />
              <span class="min-w-0">
                <span
                  :class="[
                    'block font-medium',
                    mode === option.value ? 'text-[var(--dm-primary)]' : 'text-[var(--dm-text)]',
                  ]"
                >
                  {{ option.label }}
                </span>
                <span class="mt-0.5 block text-xs leading-5 text-[var(--dm-text-muted)]">
                  {{ option.description }}
                </span>
              </span>
            </label>
          </fieldset>
          <p
            v-if="mode === 'replaceAll'"
            class="mt-3 rounded-[var(--dm-radius-control)] border border-[var(--dm-danger)] bg-[var(--dm-danger-soft)] px-3 py-2 text-sm leading-6 text-[var(--dm-danger)]"
          >
            替换全部会删除现有服务导航数据，再导入文件内容。
          </p>
        </li>

        <li
          class="rounded-[var(--dm-radius-surface)] border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-xs font-semibold text-[var(--dm-primary)]"
              >
                3
              </span>
              <div>
                <h3 class="text-sm font-semibold text-[var(--dm-text)]">预检文件</h3>
                <p class="text-xs leading-5 text-[var(--dm-text-muted)]">
                  先确认摘要、冲突与错误，再写入数据。
                </p>
              </div>
            </div>
            <div class="flex w-full flex-wrap gap-2 sm:w-auto">
              <AppButton
                v-if="canSkipConflicts"
                :disabled="isImporting || isPreviewing"
                type="button"
                @click="previewSkipConflicts"
              >
                跳过冲突并导入
              </AppButton>
              <AppButton
                class="w-full sm:w-auto"
                type="button"
                :disabled="document === null || isPreviewing || isImporting"
                @click="previewImport"
              >
                <AppIcon class="mr-1.5 h-4 w-4" name="search" />
                {{ isPreviewing ? '预检中...' : '预检' }}
              </AppButton>
            </div>
          </div>

          <Transition name="dm-list">
            <section
              v-if="preview && previewIsCurrent"
              class="mt-4 grid gap-3 rounded-[var(--dm-radius-surface)] border border-[var(--dm-border)] bg-[var(--dm-surface-muted)] p-4"
            >
              <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p class="text-base font-semibold text-[var(--dm-text)]">
                  {{ preview.ok ? '预检通过' : '预检未通过' }}
                </p>
                <span class="text-sm text-[var(--dm-text-muted)]">{{ modeLabel }}</span>
              </div>

              <dl
                v-if="summary"
                class="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4"
                aria-label="导入摘要"
              >
                <div
                  class="rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface)] px-3 py-2"
                >
                  <dt class="text-xs text-[var(--dm-text-subtle)]">分类</dt>
                  <dd class="mt-0.5 text-base font-semibold text-[var(--dm-text)]">
                    {{ summary.categories }}
                  </dd>
                </div>
                <div
                  class="rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface)] px-3 py-2"
                >
                  <dt class="text-xs text-[var(--dm-text-subtle)]">标签</dt>
                  <dd class="mt-0.5 text-base font-semibold text-[var(--dm-text)]">
                    {{ summary.tags }}
                  </dd>
                </div>
                <div
                  class="rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface)] px-3 py-2"
                >
                  <dt class="text-xs text-[var(--dm-text-subtle)]">服务</dt>
                  <dd class="mt-0.5 text-base font-semibold text-[var(--dm-text)]">
                    {{ summary.items }}
                  </dd>
                </div>
                <div
                  class="rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface)] px-3 py-2"
                >
                  <dt class="text-xs text-[var(--dm-text-subtle)]">地址</dt>
                  <dd class="mt-0.5 text-base font-semibold text-[var(--dm-text)]">
                    {{ summary.endpoints }}
                  </dd>
                </div>
              </dl>

              <div
                v-if="importableSummary && skippedSummary"
                class="grid gap-3 border-t border-[var(--dm-border)] pt-3 text-sm sm:grid-cols-2"
              >
                <div>
                  <h4 class="font-medium text-[var(--dm-text)]">可导入</h4>
                  <p class="mt-1 text-[var(--dm-text-muted)]">
                    {{ importableSummary.categories }} 个分类，{{
                      importableSummary.tags
                    }}
                    个标签，{{ importableSummary.items }} 个服务，{{ importableSummary.endpoints }}
                    个地址
                  </p>
                </div>
                <div>
                  <h4 class="font-medium text-[var(--dm-text)]">将跳过</h4>
                  <p class="mt-1 text-[var(--dm-text-muted)]">
                    {{ skippedSummary.categories }} 个分类，{{ skippedSummary.tags }} 个标签，{{
                      skippedSummary.items
                    }}
                    个服务，{{ skippedSummary.endpoints }} 个地址
                  </p>
                </div>
              </div>

              <div
                v-if="hasImportableDetails || hasSkippedDetails"
                class="grid gap-3 border-t border-[var(--dm-border)] pt-3 text-sm md:grid-cols-2"
              >
                <section v-if="hasImportableDetails">
                  <h4 class="font-medium text-[var(--dm-text)]">将导入的记录</h4>
                  <div class="mt-2 grid gap-2 text-[var(--dm-text-muted)]">
                    <p v-if="preview.details?.importable.categories.length">
                      分类：{{
                        preview.details.importable.categories.map((item) => item.name).join('、')
                      }}
                    </p>
                    <p v-if="preview.details?.importable.tags.length">
                      标签：{{
                        preview.details.importable.tags.map((item) => item.name).join('、')
                      }}
                    </p>
                    <p v-if="preview.details?.importable.items.length">
                      服务：{{
                        preview.details.importable.items.map((item) => item.name).join('、')
                      }}
                    </p>
                  </div>
                </section>
                <section v-if="hasSkippedDetails">
                  <h4 class="font-medium text-[var(--dm-text)]">将跳过的记录</h4>
                  <div class="mt-2 grid gap-2 text-[var(--dm-text-muted)]">
                    <p v-if="preview.details?.skipped.categories.length">
                      分类：{{
                        preview.details.skipped.categories.map((item) => item.name).join('、')
                      }}
                    </p>
                    <p v-if="preview.details?.skipped.tags.length">
                      标签：{{ preview.details.skipped.tags.map((item) => item.name).join('、') }}
                    </p>
                    <p v-if="preview.details?.skipped.items.length">
                      服务：{{ preview.details.skipped.items.map((item) => item.name).join('、') }}
                    </p>
                  </div>
                </section>
              </div>

              <div v-if="groupedIssues.length > 0" class="grid gap-3">
                <section
                  v-for="group in groupedIssues"
                  :key="group.key"
                  class="rounded-[var(--dm-radius-control)] border border-[var(--dm-border)] bg-[var(--dm-surface)] p-3"
                >
                  <h4 class="text-sm font-medium text-[var(--dm-text)]">{{ group.label }}</h4>
                  <ul class="mt-2 grid gap-1 text-sm">
                    <li
                      v-for="issue in group.issues"
                      :key="`${issue.kind}:${issue.entityType}:${issue.entityId ?? ''}:${issue.field ?? ''}:${issue.message}`"
                      :class="
                        issue.severity === 'error'
                          ? 'text-[var(--dm-danger)]'
                          : 'text-[var(--dm-text-muted)]'
                      "
                    >
                      {{ issue.message }}
                    </li>
                  </ul>
                </section>
              </div>
            </section>
          </Transition>
        </li>

        <Transition name="dm-list">
          <li
            v-if="preview && preview.ok && previewIsCurrent"
            class="rounded-[var(--dm-radius-surface)] border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4"
          >
            <div class="flex items-center gap-3">
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-xs font-semibold text-[var(--dm-primary)]"
              >
                4
              </span>
              <h3 class="text-sm font-semibold text-[var(--dm-text)]">确认导入</h3>
            </div>

            <div
              v-if="mode === 'replaceAll'"
              class="mt-3 rounded-[var(--dm-radius-control)] border border-[var(--dm-danger)] bg-[var(--dm-danger-soft)] p-3 text-sm text-[var(--dm-danger)]"
            >
              <p v-if="currentSummary">
                当前数据：{{ currentSummary.categories }} 个分类，{{
                  currentSummary.tags
                }}
                个标签，{{ currentSummary.items }} 个服务，{{ currentSummary.endpoints }} 个地址。
              </p>
              <label class="mt-2 grid gap-1">
                <span class="font-medium">输入“替换全部”以确认</span>
                <input
                  v-model="replaceAllConfirmation"
                  class="min-h-10 rounded-[var(--dm-radius-control)] border border-[var(--dm-danger)] bg-[var(--dm-surface)] px-3 py-2 text-sm text-[var(--dm-text)]"
                  autocomplete="off"
                  :disabled="isImporting"
                  type="text"
                />
              </label>
            </div>

            <p class="mt-3 text-sm leading-6 text-[var(--dm-text-muted)]">
              {{ importConfirmationText }}
            </p>
            <div class="mt-3 flex justify-end">
              <AppButton
                class="w-full sm:w-auto"
                type="button"
                tone="primary"
                :disabled="!canImport"
                @click="executeImport"
              >
                <AppIcon class="mr-1.5 h-4 w-4" name="upload" />
                {{ isImporting ? '导入中...' : '确认导入' }}
              </AppButton>
            </div>
          </li>
        </Transition>
      </ol>
    </section>
  </main>
</template>
