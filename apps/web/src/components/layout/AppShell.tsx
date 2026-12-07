import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { Header } from './Header'
import { Sidebar } from './Sidebar'
import { useAuthStore } from '../../stores/auth.store'
import { pull, startSyncLoop } from '../../lib/sync'

export function AppShell() {
  const accessToken = useAuthStore((state) => state.accessToken)

  useEffect(() => {
    if (!accessToken) return
    const stop = startSyncLoop()
    void pull().catch(() => undefined)
    return stop
  }, [accessToken])

  return (
    <div className="min-h-screen">
      <Sidebar />
      <div className="lg:pl-60">
        <Header />
        <main className="mx-auto max-w-6xl p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
