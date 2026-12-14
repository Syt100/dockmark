import { readonly, ref } from 'vue'

export type ToastTone = 'success' | 'error' | 'info'

export type ToastMessage = {
  id: number
  message: string
  tone: ToastTone
}

const toast = ref<ToastMessage | null>(null)
let nextId = 1
let dismissTimer: ReturnType<typeof setTimeout> | null = null

function clearDismissTimer() {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer)
    dismissTimer = null
  }
}

export function showToast(
  message: string,
  options: { tone?: ToastTone; durationMs?: number } = {},
) {
  clearDismissTimer()
  const tone = options.tone ?? 'success'
  const id = nextId++
  toast.value = { id, message, tone }

  const durationMs = options.durationMs ?? (tone === 'error' ? 5000 : 3200)

  if (durationMs > 0) {
    dismissTimer = setTimeout(() => {
      if (toast.value?.id === id) {
        toast.value = null
      }
      dismissTimer = null
    }, durationMs)
  }
}

export function dismissToast() {
  clearDismissTimer()
  toast.value = null
}

export function useToast() {
  return {
    toast: readonly(toast),
    showToast,
    dismissToast,
  }
}
