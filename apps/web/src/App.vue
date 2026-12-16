<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import { currentUser, signOut } from './auth/state'
import { useModalIsolation } from './composables/modalIsolation'
import AppBrand from './components/AppBrand.vue'
import AppButton from './components/AppButton.vue'
import AppIcon from './components/AppIcon.vue'
import AppIconButton from './components/AppIconButton.vue'
import AppToast from './components/AppToast.vue'
import ThemeToggle from './components/ThemeToggle.vue'

const route = useRoute()

const primaryNavItems = [
  { to: '/services', label: '服务', icon: 'services' },
  { to: '/categories', label: '分类', icon: 'categories' },
  { to: '/tags', label: '标签', icon: 'tags' },
]
const desktopNavItems = [
  ...primaryNavItems,
  { to: '/import-export', label: '导入导出', icon: 'transfer' },
]
const moreNavItems = [
  { to: '/import-export', label: '导入导出', icon: 'transfer' },
  { to: '/about', label: '关于', icon: 'info' },
]
const editorRouteNames = new Set([
  'service-new',
  'service-edit',
  'category-new',
  'category-edit',
  'tag-new',
  'tag-edit',
])

const loggingOut = ref(false)
const isMoreOpen = ref(false)
const moreMenuLayer = ref<HTMLElement | null>(null)
let desktopNavigationQuery: MediaQueryList | null = null
useModalIsolation(() => isMoreOpen.value, moreMenuLayer)
const userLabel = computed(() => currentUser.value?.email ?? currentUser.value?.name ?? '')
const userInitial = computed(() => (userLabel.value.trim().charAt(0) || 'D').toUpperCase())
const isEditorRoute = computed(
  () => typeof route.name === 'string' && editorRouteNames.has(route.name),
)
const isMoreActive = computed(() =>
  moreNavItems.some((item) => route.path === item.to || route.path.startsWith(`${item.to}/`)),
)

function toggleMore() {
  isMoreOpen.value = !isMoreOpen.value
}

function closeMore() {
  isMoreOpen.value = false
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isMoreOpen.value) {
    closeMore()
  }
}

function handleDesktopNavigationChange(event: MediaQueryListEvent) {
  if (event.matches) {
    closeMore()
  }
}

async function logout() {
  loggingOut.value = true

  try {
    await signOut()
    window.location.assign('/login')
  } finally {
    loggingOut.value = false
  }
}

watch(() => route.fullPath, closeMore)
onMounted(() => {
  window.addEventListener('keydown', handleKeydown)

  if (typeof window.matchMedia === 'function') {
    desktopNavigationQuery = window.matchMedia('(min-width: 64rem)')
    desktopNavigationQuery.addEventListener('change', handleDesktopNavigationChange)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  desktopNavigationQuery?.removeEventListener('change', handleDesktopNavigationChange)
})
</script>

<template>
  <div v-if="currentUser" class="flex min-h-screen text-[var(--dm-text)]">
    <aside
      class="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-[var(--dm-border)] bg-[var(--dm-surface)]/75 px-4 py-5 backdrop-blur-xl lg:flex"
    >
      <RouterLink
        aria-label="Dockmark 服务首页"
        class="w-fit rounded-[var(--dm-radius-control)] px-1 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--dm-focus)]"
        to="/services"
      >
        <AppBrand />
      </RouterLink>

      <nav aria-label="主导航" class="flex flex-col gap-1">
        <RouterLink
          v-for="item in desktopNavItems"
          :key="item.to"
          active-class="is-active"
          class="dm-nav-link"
          :to="item.to"
        >
          <AppIcon class="h-[1.15rem] w-[1.15rem] opacity-80" :name="item.icon" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <div class="mt-auto grid gap-3">
        <RouterLink active-class="is-active" class="dm-nav-link" to="/about">
          <AppIcon class="h-[1.15rem] w-[1.15rem] opacity-80" name="info" />
          <span>关于</span>
        </RouterLink>

        <div class="grid gap-2 border-t border-[var(--dm-border)] pt-3">
          <div class="flex min-w-0 items-center gap-2.5 px-1">
            <span
              aria-hidden="true"
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-sm font-semibold text-[var(--dm-primary)]"
            >
              {{ userInitial }}
            </span>
            <span
              class="min-w-0 flex-1 truncate text-sm text-[var(--dm-text-muted)]"
              :title="userLabel"
            >
              {{ userLabel }}
            </span>
            <AppIconButton :disabled="loggingOut" label="退出登录" @click="logout">
              <AppIcon class="h-[1.05rem] w-[1.05rem]" name="logout" />
            </AppIconButton>
          </div>
        </div>
      </div>
    </aside>

    <div
      :class="[
        'flex min-w-0 flex-1 flex-col',
        !isEditorRoute &&
          'pb-[calc(var(--dm-bottom-nav-height)+env(safe-area-inset-bottom))] lg:pb-0',
      ]"
    >
      <header
        class="sticky top-0 z-20 border-b border-[var(--dm-border)] bg-[var(--dm-surface)]/85 backdrop-blur-xl lg:hidden"
      >
        <div class="flex items-center justify-between gap-3 px-[var(--dm-page-x)] py-3">
          <RouterLink
            aria-label="Dockmark 服务首页"
            class="rounded-[var(--dm-radius-control)] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dm-focus)]"
            to="/services"
          >
            <AppBrand />
          </RouterLink>
          <ThemeToggle />
        </div>
      </header>

      <div
        class="mx-auto w-full max-w-6xl flex-1 px-[var(--dm-page-x)] pb-[var(--dm-page-y)] pt-[var(--dm-page-y)] lg:pt-0"
      >
        <div class="hidden justify-end py-4 lg:flex">
          <ThemeToggle />
        </div>
        <RouterView />
      </div>
    </div>

    <nav
      v-if="!isEditorRoute"
      aria-label="底部导航"
      class="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--dm-border)] bg-[var(--dm-surface)]/90 px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl lg:hidden"
    >
      <div class="mx-auto grid max-w-md grid-cols-4 gap-1">
        <RouterLink
          v-for="item in primaryNavItems"
          :key="item.to"
          active-class="is-active"
          class="dm-bottom-nav-item"
          :to="item.to"
        >
          <AppIcon class="h-5 w-5" :name="item.icon" />
          <span>{{ item.label }}</span>
        </RouterLink>
        <button
          :aria-expanded="isMoreOpen"
          aria-controls="mobile-more-menu"
          aria-haspopup="dialog"
          :class="['dm-bottom-nav-item', isMoreActive && !isMoreOpen ? 'is-active' : '']"
          type="button"
          @click="toggleMore"
        >
          <AppIcon class="h-5 w-5" name="ellipsis" />
          <span>更多</span>
        </button>
      </div>
    </nav>

    <div ref="moreMenuLayer" class="contents">
      <Transition name="dm-fade">
        <button
          v-if="isMoreOpen"
          aria-label="关闭更多菜单"
          class="fixed inset-0 z-40 cursor-default bg-[var(--dm-overlay)] backdrop-blur-[2px] lg:hidden"
          type="button"
          @click="closeMore"
        ></button>
      </Transition>

      <Transition name="dm-sheet">
        <section
          v-if="isMoreOpen"
          id="mobile-more-menu"
          aria-label="更多"
          aria-modal="true"
          class="fixed inset-x-3 bottom-[calc(var(--dm-bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-50 grid gap-1 rounded-[var(--dm-radius-surface)] border border-[var(--dm-border)] bg-[var(--dm-surface-elevated)] p-3 shadow-[var(--dm-shadow-elevated)] lg:hidden"
          role="dialog"
        >
          <div
            class="mb-1 flex min-w-0 items-center gap-3 rounded-[var(--dm-radius-control)] bg-[var(--dm-surface-muted)] px-3 py-2.5"
          >
            <span
              aria-hidden="true"
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--dm-primary-soft)] text-sm font-semibold text-[var(--dm-primary)]"
            >
              {{ userInitial }}
            </span>
            <span
              class="min-w-0 flex-1 truncate text-sm text-[var(--dm-text-muted)]"
              :title="userLabel"
            >
              {{ userLabel }}
            </span>
          </div>
          <RouterLink
            v-for="item in moreNavItems"
            :key="item.to"
            active-class="is-active"
            class="dm-nav-link"
            :to="item.to"
            @click="closeMore"
          >
            <AppIcon class="h-[1.15rem] w-[1.15rem] opacity-80" :name="item.icon" />
            <span>{{ item.label }}</span>
          </RouterLink>
          <div class="my-1 border-t border-[var(--dm-border)]"></div>
          <AppButton
            class="justify-start gap-2"
            :disabled="loggingOut"
            tone="ghost"
            @click="logout"
          >
            <AppIcon class="h-4 w-4" name="logout" />
            退出登录
          </AppButton>
        </section>
      </Transition>
    </div>
    <AppToast />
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
    <AppToast />
  </div>
</template>
