import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError } from '../../lib/api'
import { Button } from '../../components/ui/Button'
import { PublicLayout } from './PublicLayout'
import {
  ClientForm,
  EmployeeCards,
  ServiceCards,
  SlotPicker,
  groupSlots,
} from './PublicBookingSteps'
import { downloadIcs } from '../../lib/ics'
import { toDateOnly, addDays, formatIsoDateTime } from '../../lib/date'

export interface PublicService {
  id: string
  name: string
  durationMin: number
  priceCUP: number
  priceUSD: number
}

export interface PublicEmployee {
  id: string
  name: string
  color: string
}

interface PublicBusinessData {
  business: { name: string; slug: string; currency: string; timezone: string }
  phone?: string | null
  services: PublicService[]
  employees: PublicEmployee[]
}

interface BookResponse {
  appointmentId: string
  code: string
}

const CUBA_PHONE_RE = /^\+53\s?5\d{7}$/

type Screen = 'wizard' | 'success'

export function PublicBookingPage() {
  const { slug = '' } = useParams()

  const [step, setStep] = useState(1)
  const [screen, setScreen] = useState<Screen>('wizard')
  const [serviceId, setServiceId] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [date, setDate] = useState(toDateOnly(new Date()))
  const [startAt, setStartAt] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [booking, setBooking] = useState<BookResponse | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const businessQuery = useQuery({
    queryKey: ['public-business', slug],
    queryFn: async () => {
      const response = await api.get<PublicBusinessData>(`/api/v1/public/${slug}`)
      return response.data
    },
    enabled: Boolean(slug),
    retry: false,
  })

  const availabilityQuery = useQuery({
    queryKey: ['public-availability', slug, serviceId, employeeId, date],
    queryFn: async () => {
      const params: Record<string, string> = { serviceId, date }
      if (employeeId) params.employeeId = employeeId
      const response = await api.get<{
        slots: { startAt: string; available: boolean }[]
      }>(`/api/v1/public/${slug}/availability`, { params })
      return response.data
    },
    enabled: Boolean(slug && serviceId && step === 3),
    staleTime: 10_000,
  })

  const groups = useMemo(
    () => groupSlots(availabilityQuery.data?.slots ?? []),
    [availabilityQuery.data],
  )

  const selectedService = businessQuery.data?.services.find((s) => s.id === serviceId)
  const selectedEmployee = businessQuery.data?.employees.find((e) => e.id === employeeId)

  const minDate = toDateOnly(new Date())
  const maxDate = toDateOnly(addDays(new Date(), 30))

  function canContinue(): boolean {
    if (step === 1) return Boolean(serviceId)
    if (step === 2) return true // empleado opcional ('' = cualquiera)
    return Boolean(startAt)
  }

  function handleContinue() {
    setSubmitError(null)
    setStep((current) => Math.min(current + 1, 4))
  }

  function handleBack() {
    setSubmitError(null)
    setStep((current) => Math.max(current - 1, 1))
  }

  async function handleSubmit() {
    const nextErrors: Record<string, string> = {}
    if (clientName.trim().length < 2) {
      nextErrors.name = 'Escribe tu nombre (mínimo 2 caracteres)'
    }
    if (!CUBA_PHONE_RE.test(clientPhone.trim())) {
      nextErrors.phone = 'Usa el formato +53 5XXXXXXX (móvil cubano)'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    // Honeypot: si el campo oculto "website" tiene contenido es un bot.
    // Se responde con éxito aparente SIN llamar a la API (bloqueo silencioso).
    if (website.trim() !== '') {
      setBooking(null)
      setScreen('success')
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      const body: Record<string, unknown> = {
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        serviceId,
        startAt,
        honeypot: website,
      }
      if (employeeId) body.employeeId = employeeId
      const response = await api.post<BookResponse>(`/api/v1/public/${slug}/book`, body)
      setBooking(response.data)
      setScreen('success')
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'SLOT_OCCUPIED') {
          setSubmitError(
            'Ese horario acaba de ser reservado por otra persona. Elige otro horario.',
          )
          setStep(3)
          void availabilityQuery.refetch()
        } else if (error.code === 'RATE_LIMITED') {
          setSubmitError(
            'Demasiados intentos. Espera un minuto antes de volver a intentarlo.',
          )
        } else {
          setSubmitError(error.message || 'No se pudo completar la reserva. Intenta de nuevo.')
        }
      } else {
        setSubmitError('No se pudo completar la reserva. Intenta de nuevo.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  /* ---------- Cargando / 404 ---------- */

  if (businessQuery.isLoading) {
    return (
      <PublicLayout businessName="ReservaYa">
        <p className="py-12 text-center text-sm text-slate-500">Cargando…</p>
      </PublicLayout>
    )
  }

  if (businessQuery.isError || !businessQuery.data) {
    const status = businessQuery.error instanceof ApiError ? businessQuery.error.statusCode : 0
    const notFound = status === 404
    return (
      <PublicLayout businessName="ReservaYa">
        <div className="py-12 text-center">
          <p className="text-4xl">{notFound ? '🔍' : '⚠️'}</p>
          <h1 className="mt-4 text-lg font-bold">
            {notFound
              ? 'Esta página de reservas no está disponible'
              : 'No se pudo cargar la página'}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {notFound
              ? 'El enlace no existe o el negocio desactivó las reservas en línea. Verifica el enlace con el negocio.'
              : 'Intenta de nuevo en unos momentos.'}
          </p>
        </div>
      </PublicLayout>
    )
  }

  const data = businessQuery.data

  /* ---------- Éxito ---------- */

  if (screen === 'success') {
    // Honeypot detectado: éxito aparente sin código (bloqueo silencioso).
    if (!booking) {
      return (
        <PublicLayout businessName={data.business.name} slug={data.business.slug} phone={data.phone}>
          <div className="py-12 text-center">
            <p className="text-4xl">✅</p>
            <h1 className="mt-4 text-lg font-bold">Reserva registrada</h1>
            <p className="mt-2 text-sm text-slate-500">
              Pronto recibirás la confirmación de tu cita.
            </p>
          </div>
        </PublicLayout>
      )
    }

    const code = booking.code
    const employeeName = selectedEmployee ? selectedEmployee.name : 'Cualquiera disponible'
    const waText = encodeURIComponent(
      `Hola ${data.business.name}! Acabo de reservar ${selectedService?.name ?? 'una cita'} ` +
        `el ${formatIsoDateTime(startAt)}. Mi código es ${code}.`,
    )
    const waPhone = clientPhone.replace(/\D/g, '')

    return (
      <PublicLayout businessName={data.business.name} slug={data.business.slug} phone={data.phone}>
        <div className="py-8 text-center">
          <p className="text-5xl">🎉</p>
          <h1 className="mt-4 text-xl font-bold">¡Reserva confirmada!</h1>
          <p className="mt-2 text-sm text-slate-500">
            Guarda este código para consultar o reprogramar tu cita:
          </p>
          <p
            data-testid="booking-code"
            className="mx-auto mt-4 w-fit rounded-xl bg-brand-50 px-6 py-3 font-mono text-3xl font-bold tracking-[0.3em] text-brand-700"
          >
            {code}
          </p>

          <div className="mt-6 space-y-1 rounded-xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-200">
            <p className="text-sm">
              <span className="font-semibold">Servicio:</span> {selectedService?.name}
            </p>
            <p className="text-sm">
              <span className="font-semibold">Profesional:</span> {employeeName}
            </p>
            <p className="text-sm">
              <span className="font-semibold">Fecha y hora:</span> {formatIsoDateTime(startAt)}
            </p>
          </div>

          <div className="mt-6 space-y-3">
            <Button
              className="w-full py-3 text-base"
              onClick={() =>
                downloadIcs(`reserva-${code}.ics`, {
                  title: `${selectedService?.name ?? 'Cita'} — ${data.business.name}`,
                  startAt,
                  durationMin: selectedService?.durationMin ?? 30,
                  description: `Código de reserva: ${code}`,
                  location: data.business.name,
                })
              }
            >
              📅 Añadir al calendario
            </Button>
            <Link
              to={`/r/${data.business.slug}/appointment/${code}`}
              className="block w-full rounded-md bg-white px-4 py-3 text-center text-base font-medium text-brand-700 ring-1 ring-inset ring-brand-600 hover:bg-brand-50"
            >
              Consultar mi cita
            </Link>
            {waPhone && (
              <a
                href={`https://wa.me/${waPhone}?text=${waText}`}
                target="_blank"
                rel="noreferrer"
                className="block w-full rounded-md bg-green-600 px-4 py-3 text-center text-base font-medium text-white hover:bg-green-700"
              >
                💬 Recordar por WhatsApp
              </a>
            )}
          </div>
        </div>
      </PublicLayout>
    )
  }

  /* ---------- Wizard ---------- */

  return (
    <PublicLayout businessName={data.business.name} slug={data.business.slug} phone={data.phone}>
      {submitError && (
        <div
          role="alert"
          className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ring-1 ring-amber-300"
        >
          {submitError}
        </div>
      )}

      {step === 1 && (
        <ServiceCards
          services={data.services}
          value={serviceId}
          onSelect={(id) => {
            setServiceId(id)
            setSubmitError(null)
          }}
        />
      )}

      {step === 2 && (
        <EmployeeCards
          employees={data.employees}
          value={employeeId}
          onSelect={(id) => {
            setEmployeeId(id)
            setSubmitError(null)
          }}
        />
      )}

      {step === 3 && (
        <SlotPicker
          date={date}
          minDate={minDate}
          maxDate={maxDate}
          onDateChange={(value) => {
            setDate(value)
            setStartAt('')
            setSubmitError(null)
          }}
          groups={groups}
          loading={availabilityQuery.isLoading}
          value={startAt}
          onSelect={(value) => {
            setStartAt(value)
            setSubmitError(null)
          }}
        />
      )}

      {step === 4 && (
        <ClientForm
          name={clientName}
          phone={clientPhone}
          website={website}
          errors={errors}
          loading={submitting}
          onChange={(field, value) => {
            if (field === 'name') setClientName(value)
            else if (field === 'phone') setClientPhone(value)
            else setWebsite(value)
          }}
          onSubmit={handleSubmit}
        />
      )}

      {step < 4 && (
        <div className="mt-8 flex gap-3">
          {step > 1 && (
            <Button variant="secondary" size="lg" className="flex-1 py-3" onClick={handleBack}>
              ← Atrás
            </Button>
          )}
          <Button
            size="lg"
            className="flex-1 py-3"
            disabled={!canContinue()}
            onClick={handleContinue}
          >
            Continuar →
          </Button>
        </div>
      )}

      {step > 1 && step < 4 && (
        <button
          type="button"
          onClick={handleBack}
          className="mt-4 block w-full text-center text-sm text-slate-500 hover:underline"
        >
          Volver al paso anterior
        </button>
      )}
    </PublicLayout>
  )
}
