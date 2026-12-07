import clsx from 'clsx'
import { useToast } from '../../hooks/useToast'
import type { ToastType } from '../../stores/ui.store'

const typeStyles: Record<ToastType, string> = {
  success: 'bg-emerald-600 text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-slate-800 text-white dark:bg-slate-700',
}

export function ToastHost() {
  const { toasts, dismissToast } = useToast()

  if (toasts.length === 0) return null

  return (
    <div aria-live="polite" className="fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={clsx(
            'flex items-start justify-between gap-3 rounded-lg px-4 py-3 text-sm shadow-lg',
            typeStyles[toast.type],
          )}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Descartar"
            onClick={() => dismissToast(toast.id)}
            className="opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
