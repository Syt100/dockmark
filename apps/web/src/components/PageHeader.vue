<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <section class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="min-w-0">
      <h1
        class="text-[1.7rem] font-semibold leading-tight tracking-tight text-[var(--dm-text)] sm:text-[2rem]"
      >
        {{ title }}
      </h1>
      <p v-if="description" class="mt-2 max-w-2xl text-sm leading-6 text-[var(--dm-text-muted)]">
        {{ description }}
      </p>
    </div>
    <div
      v-if="$slots.actions"
      class="flex shrink-0 flex-wrap items-center gap-[var(--dm-toolbar-gap)]"
    >
      <slot name="actions" />
    </div>
  </section>
</template>
