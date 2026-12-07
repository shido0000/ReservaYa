import { useUiStore } from '../../stores/ui.store'
import { useAuthStore, selectActiveBusiness } from '../../stores/auth.store'
import { BusinessSwitcher } from './BusinessSwitcher'
import { OnlineIndicator } from './OnlineIndicator'
import { PlanBadge } from './PlanBadge'
import { UserMenu } from './UserMenu'

export function Header() {
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)
  const activeBusiness = useAuthStore(selectActiveBusiness)

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label="Abrir menú"
        className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
      >
        ☰
      </button>
      <BusinessSwitcher />
      {activeBusiness && <PlanBadge plan={activeBusiness.plan} />}
      <div className="ml-auto flex items-center gap-3">
        <OnlineIndicator />
        <UserMenu />
      </div>
    </header>
  )
}
