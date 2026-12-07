import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useQueryClient } from '@tanstack/react-query'
import { db } from '../lib/dexie'
import { flush, pull } from '../lib/sync'
import { useOnlineStatus } from './useOnlineStatus'
import { useAuthStore } from '../stores/auth.store'

export function useSync() {
  const online = useOnlineStatus()
  const accessToken = useAuthStore((state) => state.accessToken)
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const queryClient = useQueryClient()

  const pending = useLiveQuery(() => db.syncQueue.where('status').equals('pending').count(), [])

  useEffect(() => {
    if (!online || !accessToken) return
    const handle = window.setTimeout(() => {
      void flush().then(() => {
        void pull().then(() => {
          void queryClient.invalidateQueries()
        })
      })
    }, 500)
    return () => window.clearTimeout(handle)
  }, [online, accessToken, businessId, pending, queryClient])

  return { online, pending: pending ?? 0 }
}
