import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Textarea } from '../../components/ui/Textarea'
import { Button } from '../../components/ui/Button'
import { useClients } from '../../hooks/useClients'
import { useEmployees } from '../../hooks/useEmployees'
import { useServices } from '../../hooks/useServices'
import { useAvailability } from '../../hooks/useAvailability'
import { useAppointmentMutations, type CreateAppointmentInput } from '../../hooks/useAppointments'
import { useDebounce } from '../../hooks/useDebounce'
import { useToast } from '../../hooks/useToast'
import { ApiError } from '../../lib/api'
import { toDateOnly } from '../../lib/date'

const CUBA_PHONE_RE = /^\+53\s?5\d{7}$/

const ERROR_MESSAGES: Record<string, string> = {
  SLOT_OCCUPIED: 'Ese horario ya está ocupado. Elige otro slot.',
  OUTSIDE_SCHEDULE: 'La hora elegida está fuera del horario laboral.',
  BLOCKED_TIME: 'La hora elegida está bloqueada.',
  PLAN_LIMIT_REACHED: 'Alcanzaste el límite de tu plan. Mejora a PRO para más citas.',
}

export interface AppointmentModalDefaults {
  startAt?: string
  employeeId?: string
}

export function AppointmentModal({
  open,
  onClose,
  defaults,
  presetClientName,
}: {
  open: boolean
  onClose: () => void
  defaults?: AppointmentModalDefaults
  presetClientName?: string
}) {
  const { data: employees } = useEmployees()
  const { data: services } = useServices()
  const { create } = useAppointmentMutations()
  const toast = useToast()

  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [q, setQ] = useState('')
  const debouncedQ = useDebounce(q, 300)
  const { data: clientsResult, isLoading: clientsLoading } = useClients({
    q: debouncedQ || undefined,
    pageSize: 10,
  })
  const [clientId, setClientId] = useState('')
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [date, setDate] = useState(toDateOnly(new Date()))
  const [startAt, setStartAt] = useState('')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setMode('existing')
    setQ('')
    setClientId('')
    setNewName(presetClientName ?? '')
    setNewPhone('')
    setServiceId('')
    setEmployeeId(defaults?.employeeId ?? '')
    setDate(defaults?.startAt ? defaults.startAt.slice(0, 10) : toDateOnly(new Date()))
    setStartAt(defaults?.startAt ?? '')
    setNotes('')
    setErrors({})
  }, [open, defaults, presetClientName])

  const { data: availability } = useAvailability({
    date: date || undefined,
    serviceId: serviceId || undefined,
    employeeId: employeeId || undefined,
  })
  const slots = availability?.slots ?? []

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    if (mode === 'existing' && !clientId) nextErrors.clientId = 'Selecciona un cliente'
    if (mode === 'new') {
      if (newName.trim().length < 2) nextErrors.newName = 'Mínimo 2 caracteres'
      if (!CUBA_PHONE_RE.test(newPhone.trim())) nextErrors.newPhone = 'Formato: +53 5xxxxxxx'
    }
    if (!serviceId) nextErrors.serviceId = 'Selecciona un servicio'
    if (!employeeId) nextErrors.employeeId = 'Selecciona un empleado'
    if (!startAt) nextErrors.startAt = 'Selecciona un horario'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const input: CreateAppointmentInput = {
      ...(mode === 'existing'
        ? { clientId }
        : { client: { name: newName.trim(), phone: newPhone.replace(/\s+/g, '') } }),
      employeeId,
      serviceId,
      startAt,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    }
    try {
      await create.mutateAsync(input)
      toast.success('Cita creada')
      onClose()
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors({ form: ERROR_MESSAGES[error.code] ?? error.message })
      } else {
        setErrors({ form: 'Error inesperado al crear la cita' })
      }
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nueva cita" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {mode === 'existing' ? (
          <div className="space-y-2">
            <Input
              label="Buscar cliente (nombre o teléfono)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Yanet o +53 5…"
            />
            <Select
              label="Cliente"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              error={errors.clientId}
            >
              <option value="">{clientsLoading ? 'Cargando…' : 'Selecciona un cliente'}</option>
              {(clientsResult?.items ?? []).map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name} — {client.phone}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setMode('new')
                setClientId('')
                setErrors({})
              }}
            >
              + Nuevo cliente
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nombre del cliente"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                error={errors.newName}
              />
              <Input
                label="Teléfono"
                placeholder="+53 51234567"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                error={errors.newPhone}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setMode('existing')
                setErrors({})
              }}
            >
              ← Buscar cliente existente
            </Button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Servicio"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
            error={errors.serviceId}
          >
            <option value="">Selecciona un servicio</option>
            {(services ?? [])
              .filter((service) => service.isActive)
              .map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} ({service.durationMin} min)
                </option>
              ))}
          </Select>
          <Select
            label="Empleado"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            error={errors.employeeId}
          >
            <option value="">Selecciona un empleado</option>
            {(employees ?? [])
              .filter((employee) => employee.isActive)
              .map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
          </Select>
        </div>

        <Input
          label="Fecha"
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setStartAt('')
          }}
        />

        <div>
          <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">
            Horario {serviceId ? '' : '(elige un servicio primero)'}
          </p>
          {!serviceId ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Selecciona servicio, empleado y fecha para ver los slots.
            </p>
          ) : slots.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Sin disponibilidad para este día.
            </p>
          ) : (
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
              {slots.map((slot) => (
                <button
                  key={slot.startAt}
                  type="button"
                  disabled={!slot.available}
                  onClick={() => setStartAt(slot.startAt)}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium ring-1 ring-inset transition-colors ${
                    startAt === slot.startAt
                      ? 'bg-brand-600 text-white ring-brand-600'
                      : slot.available
                        ? 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-600'
                        : 'cursor-not-allowed bg-slate-100 text-slate-400 line-through ring-slate-200 dark:bg-slate-800 dark:ring-slate-700'
                  }`}
                >
                  {slot.startAt.slice(11, 16)}
                </button>
              ))}
            </div>
          )}
          {errors.startAt && (
            <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
              {errors.startAt}
            </p>
          )}
        </div>

        <Textarea
          label="Notas"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Detalles opcionales de la cita"
        />

        {errors.form && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {errors.form}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={create.isPending}>
            Crear cita
          </Button>
        </div>
      </form>
    </Modal>
  )
}
