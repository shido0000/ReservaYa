import { useLiveQuery } from 'dexie-react-hooks'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { db } from '../../lib/dexie'
import { useAuthStore } from '../../stores/auth.store'

export function OnlineIndicator() {
  const online = useOnlineStatus()
  const authenticated = useAuthStore((state) => Boolean(state.accessToken))
  const pending = useLiveQuery(() => db.syncQueue.where('status').equals('pending').count(), [])

  if (!authenticated) return null

  if (!online) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Offline{pending ? ` · ${pending} pendientes` : ''}
      </span>
    )
  }

  if (pending) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-900/50 dark:text-sky-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
        {pending} pendientes
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
      <span className="h-2 w-2 rounded-full bg-emerald-500" />
      En línea
    </span>
  )
}
