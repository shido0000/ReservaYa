import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useAppointmentMutations } from '../../hooks/useAppointments'
import { useToast } from '../../hooks/useToast'
import { formatIsoDateTime } from '../../lib/date'
import { StatusBadge } from '../clients/StatusBadge'
import type { AppointmentWithRefs } from '../../types/api'

export function ConflictsPanel({
  items,
  onReschedule,
}: {
  items: AppointmentWithRefs[]
  onReschedule: (appointment: AppointmentWithRefs) => void
}) {
  const { updateStatus } = useAppointmentMutations()
  const toast = useToast()

  if (items.length === 0) return null

  const handleCancel = async (appointment: AppointmentWithRefs) => {
    try {
      await updateStatus.mutateAsync({ id: appointment.id, status: 'CANCELLED' })
      toast.success('Cita cancelada')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cancelar')
    }
  }

  return (
    <div className="space-y-2" data-testid="conflicts-panel">
      <div
        role="alert"
        className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-200"
      >
        <span aria-hidden="true">⚠️</span>
        <span>
          Hay <strong>{items.length}</strong> cita{items.length === 1 ? '' : 's'} en conflicto de
          horario. Reprograma o cancela para resolverlas.
        </span>
      </div>
      <Card>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((appointment) => (
            <li
              key={appointment.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <div className="text-sm">
                <p className="font-medium text-slate-800 dark:text-slate-100">
                  {appointment.client.name} · {appointment.service.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatIsoDateTime(appointment.startAt)} · {appointment.employee.name}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={appointment.status} />
                <Button size="sm" variant="secondary" onClick={() => onReschedule(appointment)}>
                  Resolver
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={updateStatus.isPending}
                  onClick={() => handleCancel(appointment)}
                >
                  Cancelar cita
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
