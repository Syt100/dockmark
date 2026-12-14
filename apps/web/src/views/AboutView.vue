<script setup lang="ts">
import { computed } from 'vue'

import { buildInfo, formatBuildTime } from '../buildInfo'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'

const displayedVersion = computed(() => `v${buildInfo.version}`)
const displayedBuildTime = computed(() => formatBuildTime(buildInfo.buildTime))
</script>

<template>
  <main class="dm-page-grid">
    <PageHeader title="关于 Dockmark" description="个人 Homelab 服务导航与浏览器书签同步系统。" />

    <section class="dm-surface dm-card grid gap-6 p-6 sm:p-8">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span
          class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--dm-primary-soft)] text-[var(--dm-primary)] ring-1 ring-inset ring-[var(--dm-border)]"
        >
          <AppIcon class="h-6 w-6" name="services" />
        </span>
        <div class="min-w-0">
          <h1 class="text-xl font-semibold tracking-tight text-[var(--dm-text)]">Dockmark</h1>
          <p class="mt-2 max-w-2xl text-sm leading-6 text-[var(--dm-text-muted)]">
            Dockmark 是运行在 Cloudflare Serverless 平台上的个人 Homelab
            服务导航与浏览器书签同步系统。当前阶段优先完善服务导航，不保存密码、token
            或其他登录秘密。
          </p>
        </div>
      </div>

      <dl
        class="grid gap-x-6 gap-y-4 border-t border-[var(--dm-border)] pt-6 text-sm sm:grid-cols-[8rem_1fr] sm:items-center"
      >
        <dt class="text-[var(--dm-text-muted)]">版本号</dt>
        <dd class="min-w-0">
          <span
            class="inline-flex rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-2.5 py-1 font-mono text-xs text-[var(--dm-text)] ring-1 ring-inset ring-[var(--dm-border)]"
          >
            {{ displayedVersion }}
          </span>
        </dd>

        <dt class="text-[var(--dm-text-muted)]">Git 提交</dt>
        <dd class="min-w-0">
          <span
            class="inline-flex max-w-full truncate rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-2.5 py-1 font-mono text-xs text-[var(--dm-text)] ring-1 ring-inset ring-[var(--dm-border)]"
          >
            {{ buildInfo.commitShort }}
          </span>
        </dd>

        <dt class="text-[var(--dm-text-muted)]">构建时间</dt>
        <dd class="min-w-0">
          <span
            class="inline-flex max-w-full truncate rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-2.5 py-1 font-mono text-xs text-[var(--dm-text)] ring-1 ring-inset ring-[var(--dm-border)]"
          >
            {{ displayedBuildTime }}
          </span>
        </dd>
      </dl>
    </section>
  </main>
</template>
