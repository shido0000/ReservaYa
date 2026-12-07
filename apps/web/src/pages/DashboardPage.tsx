import { Card } from '../components/ui/Card'
import { useAuth } from '../hooks/useAuth'
import { Navigate } from 'react-router-dom'

const placeholderCards = [
  { title: 'Citas de hoy', value: '—' },
  { title: 'Clientes', value: '—' },
  { title: 'Servicios activos', value: '—' },
  { title: 'Empleados', value: '—' },
]

export function DashboardPage() {
  const { user, activeBusiness } = useAuth()

  // Onboarding: primer login de un negocio sin configurar (sin onboardedAt).
  // `undefined` = dato viejo en caché de localStorage → no se fuerza el wizard.
  if (activeBusiness && activeBusiness.onboardedAt === null) {
    return <Navigate to="/onboarding" replace />
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-bold">
          Bienvenido a ReservaYa{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {activeBusiness
            ? `Estás gestionando ${activeBusiness.name}.`
            : 'Aún no tienes un negocio activo.'}{' '}
          Las pantallas de agenda llegan en la fase 7.
        </p>
      </header>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {placeholderCards.map((card) => (
          <Card key={card.title}>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {card.title}
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-300 dark:text-slate-600">
              {card.value}
            </p>
          </Card>
        ))}
      </div>
      <Card title="Próximas citas">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Aquí verás la agenda del día (fase 7).
        </p>
      </Card>
    </div>
  )
}
