import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { useAppointmentMutations } from '../../hooks/useAppointments'
import { useToast } from '../../hooks/useToast'
import { formatIsoDateTime } from '../../lib/date'
import { formatDuration, formatMoney } from '../../lib/format'
import { StatusBadge } from '../clients/StatusBadge'
import type { AppointmentWithRefs } from '../../types/api'

export function AppointmentDetail({
  appointment,
  onClose,
  onReschedule,
}: {
  appointment: AppointmentWithRefs | null
  onClose: () => void
  onReschedule: (appointment: AppointmentWithRefs) => void
}) {
  const { updateStatus, pay, remove } = useAppointmentMutations()
  const toast = useToast()
  const [payOpen, setPayOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'CASH' | 'TRANSFER'>('CASH')

  useEffect(() => {
    if (!appointment) return
    setPayOpen(false)
    setAmount(String(appointment.priceCUP))
    setMethod('CASH')
  }, [appointment])

  if (!appointment) return null

  const status = appointment.status
  const canConfirm = status === 'PENDING' || status === 'CONFLICTED'
  const canAttend = status === 'CONFIRMED'
  const canNoShow = status === 'CONFIRMED'
  const canCancel = status === 'PENDING' || status === 'CONFIRMED' || status === 'CONFLICTED'
  const canPay = status === 'ATTENDED' && appointment.paidCUP == null
  const canDelete = status === 'PENDING'

  const waDigits = appointment.client.phone.replace(/\D/g, '')
  const waText = encodeURIComponent(
    `Hola ${appointment.client.name}, te recordamos tu cita de ${appointment.service.name} el ${formatIsoDateTime(appointment.startAt)}. ¡Te esperamos!`,
  )

  const changeStatus = async (next: string, message: string) => {
    try {
      await updateStatus.mutateAsync({ id: appointment.id, status: next })
      toast.success(message)
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la cita')
    }
  }

  const handleDelete = async () => {
    try {
      await remove.mutateAsync(appointment.id)
      toast.success('Cita eliminada')
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la cita')
    }
  }

  const handlePay = async () => {
    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) {
      toast.error('Monto inválido')
      return
    }
    try {
      await pay.mutateAsync({ id: appointment.id, amountCUP: value, method })
      toast.success('Pago registrado')
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo registrar el pago')
    }
  }

  return (
    <Modal open={Boolean(appointment)} onClose={onClose} title="Detalle de la cita" size="md">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <StatusBadge status={status} />
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {formatIsoDateTime(appointment.startAt)} · {formatDuration(appointment.durationMin)}
          </span>
        </div>

        <div className="grid gap-2 text-sm">
          <p>
            <span className="text-slate-500 dark:text-slate-400">Cliente: </span>
            <span className="font-medium">{appointment.client.name}</span>{' '}
            <span className="text-slate-500 dark:text-slate-400">({appointment.client.phone})</span>
          </p>
          <p>
            <span className="text-slate-500 dark:text-slate-400">Servicio: </span>
            <span className="font-medium">{appointment.service.name}</span>{' '}
            <span className="text-slate-500 dark:text-slate-400">
              ({formatMoney(appointment.priceCUP)})
            </span>
          </p>
          <p>
            <span className="text-slate-500 dark:text-slate-400">Empleado: </span>
            <span className="font-medium">{appointment.employee.name}</span>
          </p>
          {appointment.notes && (
            <p>
              <span className="text-slate-500 dark:text-slate-400">Notas: </span>
              {appointment.notes}
            </p>
          )}
          {appointment.paidCUP != null && (
            <p>
              <Badge tone="green">
                Pagado {formatMoney(appointment.paidCUP)} · {appointment.paymentMethod}
              </Badge>
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {canConfirm && (
            <Button size="sm" onClick={() => changeStatus('CONFIRMED', 'Cita confirmada')}>
              Confirmar
            </Button>
          )}
          {canAttend && (
            <Button size="sm" onClick={() => changeStatus('ATTENDED', 'Cita atendida')}>
              Atender
            </Button>
          )}
          {canNoShow && (
            <Button size="sm" variant="secondary" onClick={() => changeStatus('NO_SHOW', 'Marcada como no asistió')}>
              No asistió
            </Button>
          )}
          {canCancel && (
            <Button size="sm" variant="danger" onClick={() => changeStatus('CANCELLED', 'Cita cancelada')}>
              Cancelar
            </Button>
          )}
          {(status === 'PENDING' || status === 'CONFIRMED' || status === 'CONFLICTED') && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                onClose()
                onReschedule(appointment)
              }}
            >
              Reprogramar
            </Button>
          )}
          {canPay && (
            <Button size="sm" variant="secondary" onClick={() => setPayOpen((open) => !open)}>
              Cobrar
            </Button>
          )}
          {canDelete && (
            <Button size="sm" variant="ghost" onClick={handleDelete}>
              Eliminar
            </Button>
          )}
        </div>

        {payOpen && canPay && (
          <div className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                label="Monto (CUP)"
                type="number"
                min={0}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <Select
                label="Método"
                value={method}
                onChange={(e) => setMethod(e.target.value as 'CASH' | 'TRANSFER')}
              >
                <option value="CASH">Efectivo</option>
                <option value="TRANSFER">Transferencia</option>
              </Select>
            </div>
            <Button size="sm" loading={pay.isPending} onClick={handlePay}>
              Registrar pago
            </Button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <a
            href={`https://wa.me/${waDigits}?text=${waText}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            💬 Recordar por WhatsApp
          </a>
          <a
            href={`tel:${appointment.client.phone}`}
            className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200"
          >
            📞 Llamar
          </a>
        </div>
      </div>
    </Modal>
  )
}
