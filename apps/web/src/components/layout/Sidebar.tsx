import { NavLink } from 'react-router-dom'
import clsx from 'clsx'
import { useUiStore } from '../../stores/ui.store'

const links = [
  { to: '/', label: 'Dashboard', icon: '🏠' },
  { to: '/agenda', label: 'Agenda', icon: '📅' },
  { to: '/employees', label: 'Empleados', icon: '✂️' },
  { to: '/services', label: 'Servicios', icon: '🛠️' },
  { to: '/clients', label: 'Clientes', icon: '👥' },
  { to: '/reports', label: 'Reportes', icon: '📊' },
  { to: '/settings/schedules', label: 'Horarios', icon: '🕒' },
  { to: '/settings/blocks', label: 'Bloqueos', icon: '🚫' },
  { to: '/settings', label: 'Ajustes', icon: '⚙️' },
  { to: '/billing', label: 'Facturación', icon: '💳' },
]

export function Sidebar() {
  const sidebarOpen = useUiStore((state) => state.sidebarOpen)
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen)

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform dark:border-slate-800 dark:bg-slate-900 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center gap-2 border-b border-slate-200 px-4 dark:border-slate-800">
          <span className="text-lg font-bold text-brand-600 dark:text-brand-400">ReservaYa</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium',
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                )
              }
            >
              <span aria-hidden="true">{link.icon}</span>
              {link.label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  )
}
