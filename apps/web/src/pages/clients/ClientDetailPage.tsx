import { Link, useParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useClient } from '../../hooks/useClients'
import { formatIsoDateTime } from '../../lib/date'
import { formatMoney, formatPhone } from '../../lib/format'
import { STATUS_LABELS, StatusBadge } from './StatusBadge'

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, isLoading } = useClient(id)

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  if (!data) {
    return <EmptyState icon="👥" title="Cliente no encontrado" />
  }

  const { client, lastAppointments, stats } = data

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <Link to="/clients" className="text-xs text-slate-500 hover:underline dark:text-slate-400">
            ← Clientes
          </Link>
          <h1 className="text-xl font-bold">{client.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {formatPhone(client.phone)}
            {client.email ? ` · ${client.email}` : ''}
          </p>
        </div>
        {client.tags.length > 0 && (
          <span className="flex gap-1">
            {client.tags.map((tag) => (
              <Badge key={tag} tone="blue">
                {tag}
              </Badge>
            ))}
          </span>
        )}
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Citas totales</p>
          <p className="mt-1 text-2xl font-bold">{stats.totalAppointments}</p>
        </Card>
        <Card>
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Atendidas</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.completed}
          </p>
        </Card>
        <Card>
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">No shows</p>
          <p className="mt-1 text-2xl font-bold text-red-600 dark:text-red-400">{stats.noShows}</p>
        </Card>
        <Card>
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Ingresos</p>
          <p className="mt-1 text-2xl font-bold">{formatMoney(stats.totalRevenueCUP, 'CUP')}</p>
        </Card>
      </div>

      <Card title="Últimas citas">
        {lastAppointments.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Sin citas registradas.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {lastAppointments.map((appointment) => (
              <li key={appointment.id} className="flex items-center justify-between py-2.5">
                <div className="text-sm">
                  <p className="font-medium">{appointment.service.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatIsoDateTime(appointment.startAt)} · {appointment.employee.name}
                  </p>
                </div>
                <span className="flex items-center gap-2">
                  {appointment.paidCUP != null && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatMoney(appointment.paidCUP, 'CUP')}
                    </span>
                  )}
                  <StatusBadge status={appointment.status} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="text-xs text-slate-400">
        Estados posibles: {Object.values(STATUS_LABELS).join(' · ')}
      </p>
      <Button variant="ghost" onClick={() => window.history.back()}>
        Volver
      </Button>
    </div>
  )
}
