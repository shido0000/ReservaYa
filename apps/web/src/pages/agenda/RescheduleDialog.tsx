import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { useAppointmentMutations } from '../../hooks/useAppointments'
import { useAvailability } from '../../hooks/useAvailability'
import { useEmployees } from '../../hooks/useEmployees'
import { useToast } from '../../hooks/useToast'
import { ApiError } from '../../lib/api'
import type { AppointmentWithRefs } from '../../types/api'

const ERROR_MESSAGES: Record<string, string> = {
  SLOT_OCCUPIED: 'Ese horario ya está ocupado. Elige otro slot.',
  OUTSIDE_SCHEDULE: 'La hora está fuera del horario laboral.',
  BLOCKED_TIME: 'La hora está bloqueada.',
}

export function RescheduleDialog({
  appointment,
  onClose,
}: {
  appointment: AppointmentWithRefs | null
  onClose: () => void
}) {
  const { data: employees } = useEmployees()
  const { reschedule } = useAppointmentMutations()
  const toast = useToast()
  const [date, setDate] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!appointment) return
    setDate(appointment.startAt.slice(0, 10))
    setEmployeeId(appointment.employeeId)
    setError('')
  }, [appointment])

  const { data: availability, isLoading } = useAvailability({
    date: date || undefined,
    serviceId: appointment?.serviceId,
    employeeId: employeeId || undefined,
  })

  if (!appointment) return null

  const handleSubmit = async (startAt: string) => {
    setError('')
    try {
      await reschedule.mutateAsync({ id: appointment.id, startAt, employeeId })
      toast.success('Cita reprogramada')
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(ERROR_MESSAGES[err.code] ?? err.message)
      } else {
        setError('Error inesperado')
      }
    }
  }

  return (
    <Modal open={Boolean(appointment)} onClose={onClose} title="Reprogramar cita" size="md">
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {appointment.client.name} · {appointment.service.name}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Fecha" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Select
            label="Empleado"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
          >
            {(employees ?? []).map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">
            Horarios disponibles
          </p>
          {isLoading ? (
            <p className="text-sm text-slate-500">Cargando disponibilidad…</p>
          ) : !availability || availability.slots.length === 0 ? (
            <p className="text-sm text-slate-500">Sin disponibilidad para este día.</p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {availability.slots.map((slot) => (
                <Button
                  key={slot.startAt}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!slot.available}
                  loading={reschedule.isPending}
                  onClick={() => handleSubmit(slot.startAt)}
                >
                  {slot.startAt.slice(11, 16)}
                </Button>
              ))}
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
