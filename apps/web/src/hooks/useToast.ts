import { useCallback } from 'react'
import { useUiStore, type ToastType } from '../stores/ui.store'

export function useToast() {
  const toasts = useUiStore((state) => state.toasts)
  const dismissToast = useUiStore((state) => state.dismissToast)

  const showToast = useCallback((type: ToastType, message: string) => {
    return useUiStore.getState().addToast({ type, message })
  }, [])

  return {
    toasts,
    dismissToast,
    success: (message: string) => showToast('success', message),
    error: (message: string) => showToast('error', message),
    info: (message: string) => showToast('info', message),
  }
}
