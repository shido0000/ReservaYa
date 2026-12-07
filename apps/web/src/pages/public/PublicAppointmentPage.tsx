import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../../lib/api'
import { Button } from '../../components/ui/Button'
import { PublicLayout } from './PublicLayout'
import { groupSlots } from './PublicBookingSteps'
import { toDateOnly, addDays, formatIsoDateTime } from '../../lib/date'

interface PublicAppointment {
  code: string
  status: string
  startAt: string
  durationMin: number
  serviceId: string
  employeeId: string | null
  service: { name: string }
  employee: { name: string }
  clientName: string
  clientPhoneMasked: string
}

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  PENDING: { label: 'Pendiente', className: 'bg-amber-100 text-amber-800' },
  CONFIRMED: { label: 'Confirmada', className: 'bg-blue-100 text-blue-800' },
  ATTENDED: { label: 'Atendida', className: 'bg-green-100 text-green-800' },
  NO_SHOW: { label: 'No asistió', className: 'bg-red-100 text-red-800' },
  CANCELLED: { label: 'Cancelada', className: 'bg-slate-200 text-slate-600' },
  CONFLICTED: { label: 'En conflicto', className: 'bg-purple-100 text-purple-800' },
}

export function PublicAppointmentPage() {
  const { slug = '', code = '' } = useParams()
  const queryClient = useQueryClient()

  const [mode, setMode] = useState<'view' | 'reschedule'>('view')
  const [rescheduleDate, setRescheduleDate] = useState(toDateOnly(new Date()))
  const [selectedSlot, setSelectedSlot] = useState('')
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [working, setWorking] = useState(false)

  const appointmentQuery = useQuery({
    queryKey: ['public-appointment', slug, code],
    queryFn: async () => {
      const response = await api.get<PublicAppointment>(
        `/api/v1/public/${slug}/appointment/${code}`,
      )
      return response.data
    },
    enabled: Boolean(slug && code),
    retry: false,
  })

  const appointment = appointmentQuery.data
  const mutable =
    appointment !== undefined &&
    (appointment.status === 'PENDING' || appointment.status === 'CONFIRMED') &&
    new Date(appointment.startAt).getTime() > Date.now()

  const availabilityQuery = useQuery({
    queryKey: [
      'public-reschedule-availability',
      slug,
      appointment?.serviceId,
      appointment?.employeeId,
      rescheduleDate,
    ],
    queryFn: async () => {
      const params: Record<string, string> = { serviceId: appointment!.serviceId, date: rescheduleDate }
      if (appointment!.employeeId) params.employeeId = appointment!.employeeId
      const response = await api.get<{ slots: { startAt: string; available: boolean }[] }>(
        `/api/v1/public/${slug}/availability`,
        { params },
      )
      return response.data
    },
    enabled: mode === 'reschedule' && Boolean(appointment),
  })

  const groups = useMemo(
    () => groupSlots(availabilityQuery.data?.slots ?? []),
    [availabilityQuery.data],
  )

  async function handleReschedule() {
    if (!selectedSlot || !appointment) return
    setWorking(true)
    setActionError(null)
    try {
      const body: Record<string, string> = { startAt: selectedSlot }
      if (appointment.employeeId) body.employeeId = appointment.employeeId
      await api.post(`/api/v1/public/${slug}/appointment/${code}/reschedule`, body)
      setSuccessMessage('Tu cita fue reprogramada. Recuerda llegar 5 minutos antes.')
      setMode('view')
      setSelectedSlot('')
      await appointmentQuery.refetch()
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SLOT_OCCUPIED') {
        setActionError('Ese horario acaba de ocuparse. Elige otro, por favor.')
        void availabilityQuery.refetch()
      } else if (error instanceof ApiError && error.code === 'RATE_LIMITED') {
        setActionError('Demasiados intentos. Espera un minuto e inténtalo de nuevo.')
      } else {
        setActionError(
          error instanceof ApiError
            ? error.message
            : 'No se pudo reprogramar la cita. Intenta de nuevo.',
        )
      }
    } finally {
      setWorking(false)
    }
  }

  async function handleCancel() {
    setWorking(true)
    setActionError(null)
    try {
      await api.post(`/api/v1/public/${slug}/appointment/${code}/cancel`)
      setSuccessMessage('Tu cita fue cancelada.')
      setConfirmingCancel(false)
      await appointmentQuery.refetch()
      void queryClient.invalidateQueries({ queryKey: ['public-appointment', slug, code] })
    } catch (error) {
      setActionError(
        error instanceof ApiError && error.code === 'RATE_LIMITED'
          ? 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.'
          : 'No se pudo cancelar la cita. Intenta de nuevo.',
      )
    } finally {
      setWorking(false)
    }
  }

  /* ---------- Cargando / 404 ---------- */

  if (appointmentQuery.isLoading) {
    return (
      <PublicLayout businessName="ReservaYa">
        <p className="py-12 text-center text-sm text-slate-500">Cargando…</p>
      </PublicLayout>
    )
  }

  if (appointmentQuery.isError || !appointment) {
    const status = appointmentQuery.error instanceof ApiError ? appointmentQuery.error.statusCode : 0
    return (
      <PublicLayout businessName="ReservaYa">
        <div className="py-12 text-center">
          <p className="text-4xl">🔍</p>
          <h1 className="mt-4 text-lg font-bold">
            {status === 404 ? 'No encontramos tu cita' : 'No se pudo cargar la cita'}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {status === 404
              ? 'Revisa el enlace o el código de reserva. Si el problema persiste, contacta al negocio.'
              : 'Intenta de nuevo en unos momentos.'}
          </p>
        </div>
      </PublicLayout>
    )
  }

  const statusInfo = STATUS_LABELS[appointment.status] ?? {
    label: appointment.status,
    className: 'bg-slate-200 text-slate-600',
  }

  return (
    <PublicLayout businessName="ReservaYa">
      <h1 className="text-xl font-bold">Mi cita</h1>

      {successMessage && (
        <div
          role="status"
          className="mt-4 rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-800 ring-1 ring-green-300"
        >
          {successMessage}
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-300"
        >
          {actionError}
        </div>
      )}

      <div className="mt-4 space-y-1 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <p className="text-base font-bold">{appointment.clientName}</p>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusInfo.className}`}>
            {statusInfo.label}
          </span>
        </div>
        <p className="text-sm">
          <span className="font-semibold">Servicio:</span> {appointment.service.name}
        </p>
        <p className="text-sm">
          <span className="font-semibold">Profesional:</span> {appointment.employee.name}
        </p>
        <p className="text-sm">
          <span className="font-semibold">Fecha:</span>{' '}
          {formatIsoDateTime(appointment.startAt).split(' ')[0]}
        </p>
        <p className="text-sm">
          <span className="font-semibold">Hora:</span>{' '}
          {formatIsoDateTime(appointment.startAt).split(' ')[1]}
        </p>
        <p className="text-sm">
          <span className="font-semibold">Código:</span>{' '}
          <span className="font-mono font-bold">{appointment.code}</span>
        </p>
      </div>

      {mode === 'view' && (
        <div className="mt-6 space-y-3">
          {mutable ? (
            <>
              <Button
                className="w-full py-3 text-base"
                onClick={() => {
                  setMode('reschedule')
                  setActionError(null)
                  setSuccessMessage(null)
                }}
              >
                📅 Reprogramar
              </Button>
              {confirmingCancel ? (
                <div className="rounded-xl bg-red-50 p-4 ring-1 ring-red-300">
                  <p className="text-sm font-medium text-red-800">
                    ¿Seguro que quieres cancelar tu cita? Esta acción no se puede deshacer.
                  </p>
                  <div className="mt-3 flex gap-3">
                    <Button
                      variant="danger"
                      className="flex-1 py-2.5"
                      loading={working}
                      onClick={handleCancel}
                    >
                      Sí, cancelar
                    </Button>
                    <Button
                      variant="secondary"
                      className="flex-1 py-2.5"
                      onClick={() => setConfirmingCancel(false)}
                    >
                      No, volver
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="block w-full rounded-md bg-white px-4 py-3 text-center text-base font-medium text-red-600 ring-1 ring-inset ring-red-300 hover:bg-red-50"
                  onClick={() => {
                    setConfirmingCancel(true)
                    setSuccessMessage(null)
                  }}
                >
                  Cancelar cita
                </button>
              )}
            </>
          ) : (
            <p className="text-center text-sm text-slate-500">
              {appointment.status === 'CANCELLED'
                ? 'Esta cita está cancelada. Si quieres una nueva, reserva otra vez.'
                : 'Esta cita ya no se puede modificar. Contacta al negocio si lo necesitas.'}
            </p>
          )}
        </div>
      )}

      {mode === 'reschedule' && (
        <div className="mt-6 space-y-4">
          <h2 className="text-base font-bold">Elige nueva fecha y hora</h2>
          <div>
            <label
              htmlFor="reschedule-date"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Fecha (próximos 30 días)
            </label>
            <input
              id="reschedule-date"
              type="date"
              value={rescheduleDate}
              min={toDateOnly(new Date())}
              max={toDateOnly(addDays(new Date(), 30))}
              onChange={(e) => {
                setRescheduleDate(e.target.value)
                setSelectedSlot('')
                setActionError(null)
              }}
              className="block w-full rounded-lg border-2 border-slate-200 px-3 py-3 text-base focus:border-brand-600 focus:outline-none"
            />
          </div>

          {availabilityQuery.isLoading ? (
            <p className="py-4 text-center text-sm text-slate-500">Buscando horarios…</p>
          ) : groups.morning.length === 0 && groups.afternoon.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">
              No hay horarios disponibles para este día. Prueba con otra fecha.
            </p>
          ) : (
            <>
              {groups.morning.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-500">🌅 Mañana</p>
                  <div className="grid grid-cols-3 gap-2">
                    {groups.morning.map((slot) => (
                      <button
                        key={slot.startAt}
                        type="button"
                        aria-pressed={selectedSlot === slot.startAt}
                        onClick={() => setSelectedSlot(slot.startAt)}
                        className={`rounded-lg border-2 py-3 text-base font-semibold ${
                          selectedSlot === slot.startAt
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-slate-200 bg-white hover:border-brand-400'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {groups.afternoon.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-500">🌇 Tarde</p>
                  <div className="grid grid-cols-3 gap-2">
                    {groups.afternoon.map((slot) => (
                      <button
                        key={slot.startAt}
                        type="button"
                        aria-pressed={selectedSlot === slot.startAt}
                        onClick={() => setSelectedSlot(slot.startAt)}
                        className={`rounded-lg border-2 py-3 text-base font-semibold ${
                          selectedSlot === slot.startAt
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-slate-200 bg-white hover:border-brand-400'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex gap-3">
            <Button
              variant="secondary"
              className="flex-1 py-3"
              onClick={() => {
                setMode('view')
                setActionError(null)
                setSelectedSlot('')
              }}
            >
              ← Atrás
            </Button>
            <Button
              className="flex-1 py-3"
              loading={working}
              disabled={!selectedSlot}
              onClick={handleReschedule}
            >
              Confirmar nueva hora
            </Button>
          </div>
        </div>
      )}
    </PublicLayout>
  )
}
