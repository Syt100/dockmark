<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'

import { currentUser, signOut } from './auth/state'
import AppBrand from './components/AppBrand.vue'
import AppButton from './components/AppButton.vue'
import AppIcon from './components/AppIcon.vue'
import ThemeToggle from './components/ThemeToggle.vue'

const navItems = [
  { to: '/services', label: '服务', icon: 'services' },
  { to: '/categories', label: '分类', icon: 'categories' },
  { to: '/tags', label: '标签', icon: 'tags' },
  { to: '/import-export', label: '导入导出', icon: 'transfer' },
  { to: '/about', label: '关于', icon: 'info' },
]

const loggingOut = ref(false)
const userLabel = computed(() => currentUser.value?.email ?? currentUser.value?.name ?? '')
const userInitial = computed(() => (userLabel.value.trim().charAt(0) || 'D').toUpperCase())

async function logout() {
  loggingOut.value = true

  try {
    await signOut()
    window.location.assign('/login')
  } finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <div v-if="currentUser" class="flex min-h-screen text-[var(--dm-text)]">
    <aside
      class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-8 overflow-y-auto border-r border-[var(--dm-border)] bg-[var(--dm-surface)]/70 px-5 py-6 backdrop-blur-xl lg:flex"
    >
      <RouterLink
        aria-label="Dockmark 服务首页"
        class="rounded-[var(--dm-radius-control)] px-1 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--dm-focus)]"
        to="/services"
      >
        <AppBrand />
      </RouterLink>

      <nav aria-label="主导航" class="flex flex-1 flex-col gap-1">
        <RouterLink v-for="item in navItems" :key="item.to" class="dm-nav-link" :to="item.to">
          <AppIcon class="h-[1.15rem] w-[1.15rem] opacity-80" :name="item.icon" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <div class="grid gap-3 border-t border-[var(--dm-border)] pt-4">
        <div class="flex min-w-0 items-center gap-3 px-1">
          <span
            aria-hidden="true"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-sm font-semibold text-[var(--dm-primary)]"
          >
            {{ userInitial }}
          </span>
          <span class="min-w-0 flex-1 truncate text-sm text-[var(--dm-text-muted)]">
            {{ userLabel }}
          </span>
          <ThemeToggle />
        </div>
        <AppButton
          class="justify-start gap-2"
          :disabled="loggingOut"
          size="sm"
          tone="ghost"
          @click="logout"
        >
          <AppIcon class="h-4 w-4" name="logout" />
          退出
        </AppButton>
      </div>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="sticky top-0 z-20 border-b border-[var(--dm-border)] bg-[var(--dm-surface)]/80 backdrop-blur-xl lg:hidden"
      >
        <div class="flex items-center justify-between gap-3 px-[var(--dm-page-x)] pt-3">
          <RouterLink
            aria-label="Dockmark 服务首页"
            class="rounded-[var(--dm-radius-control)] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
            to="/services"
          >
            <AppBrand />
          </RouterLink>
          <div class="flex items-center gap-1">
            <span class="hidden max-w-40 truncate text-sm text-[var(--dm-text-muted)] sm:inline">
              {{ userLabel }}
            </span>
            <ThemeToggle />
            <AppButton :disabled="loggingOut" size="sm" tone="ghost" @click="logout">
              退出
            </AppButton>
          </div>
        </div>
        <nav
          aria-label="主导航"
          class="-mx-1 mt-1 flex items-center gap-1 overflow-x-auto px-[var(--dm-page-x)] pb-3"
        >
          <RouterLink v-for="item in navItems" :key="item.to" class="dm-nav-pill" :to="item.to">
            <AppIcon class="h-4 w-4 opacity-80" :name="item.icon" />
            <span>{{ item.label }}</span>
          </RouterLink>
        </nav>
      </header>

      <div class="mx-auto w-full max-w-6xl flex-1 px-[var(--dm-page-x)] py-[var(--dm-page-y)]">
        <RouterView />
      </div>
    </div>
  </div>

  <div v-else class="flex min-h-screen flex-col text-[var(--dm-text)]">
    <header
      class="flex items-center justify-between gap-3 px-[var(--dm-page-x)] py-4 sm:py-5 lg:px-10"
    >
      <AppBrand />
      <ThemeToggle />
    </header>
    <div
      class="mx-auto flex w-full max-w-6xl flex-1 flex-col px-[var(--dm-page-x)] py-[var(--dm-page-y)]"
    >
      <RouterView />
    </div>
  </div>
</template>
