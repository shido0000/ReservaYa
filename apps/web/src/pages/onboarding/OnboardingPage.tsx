import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { useAuthStore } from '../../stores/auth.store'
import { useScheduleMutations } from '../../hooks/useSchedules'
import { useEmployeeMutations } from '../../hooks/useEmployees'
import { useServiceMutations } from '../../hooks/useServices'
import type { EmployeeInput } from '../../hooks/useEmployees'
import type { ServiceInput } from '../../hooks/useServices'

const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

interface DayDraft {
  isActive: boolean
  openTime: string
  closeTime: string
}

const DEFAULT_DAYS: DayDraft[] = DAYS.map((_, index) => ({
  isActive: index < 5,
  openTime: '09:00',
  closeTime: '18:00',
}))

const DEFAULT_SERVICES = [
  { name: 'Corte', durationMin: 30, priceCUP: 300, priceUSD: 3, include: true },
  { name: 'Barba', durationMin: 20, priceCUP: 150, priceUSD: 2, include: true },
  { name: 'Corte + Barba', durationMin: 45, priceCUP: 400, priceUSD: 4, include: true },
]

const STEP_TITLES = [
  'Bienvenido a ReservaYa',
  'Configura tu horario',
  'Añade tu primer empleado',
  'Añade tus servicios',
  'Comparte tu QR',
]

export function OnboardingPage() {
  const navigate = useNavigate()
  const businesses = useAuthStore((state) => state.businesses)
  const activeBusinessId = useAuthStore((state) => state.activeBusinessId)
  const business = businesses.find((b) => b.id === activeBusinessId)
  const scheduleMutations = useScheduleMutations()
  const employeeMutations = useEmployeeMutations()
  const serviceMutations = useServiceMutations()

  const [step, setStep] = useState(0)
  const [days, setDays] = useState<DayDraft[]>(DEFAULT_DAYS)
  const [solo, setSolo] = useState(false)
  const [employeeName, setEmployeeName] = useState('')
  const [employeeColor, setEmployeeColor] = useState('#3B82F6')
  const [services, setServices] = useState(DEFAULT_SERVICES)
  const [finishing, setFinishing] = useState(false)

  const forced = new URLSearchParams(window.location.search).get('force') === '1'

  const qrQuery = useQuery({
    queryKey: ['qr', business?.slug],
    queryFn: async () => {
      const response = await api.get<Blob>('/api/v1/qr', {
        params: { slug: business?.slug },
        responseType: 'blob',
      })
      return URL.createObjectURL(response.data)
    },
    enabled: step === 4 && Boolean(business?.slug),
    staleTime: 5 * 60_000,
  })

  // Negocio ya onboarded → no corresponde el wizard (salvo relanzo manual con ?force=1).
  // Va DESPUÉS de todos los hooks para respetar las reglas de React.
  if (business && business.onboardedAt !== null && !forced) {
    return <Navigate to="/agenda" replace />
  }

  async function markOnboarded() {
    try {
      await api.patch('/api/v1/business/onboarded')
    } catch {
      // No bloquea: el wizard se puede repetir desde Ajustes.
    }
    useAuthStore.setState((state) => ({
      businesses: state.businesses.map((b) =>
        b.id === activeBusinessId ? { ...b, onboardedAt: new Date().toISOString() } : b,
      ),
    }))
  }

  async function finish() {
    if (finishing) return
    setFinishing(true)
    await markOnboarded()
    navigate('/agenda')
  }

  async function skip() {
    // Saltar igualmente marca el onboarding para no repetir el wizard en cada login.
    await finish()
  }

  async function next() {
    if (step === 0) {
      setStep(1)
      return
    }
    if (step === 1) {
      for (const [index, day] of days.entries()) {
        if (!day.isActive) continue
        await scheduleMutations.save.mutateAsync({
          dayOfWeek: index,
          openTime: day.openTime,
          closeTime: day.closeTime,
          isActive: true,
        })
      }
      setStep(2)
      return
    }
    if (step === 2) {
      const input: EmployeeInput = {
        name: solo ? 'Yo' : employeeName.trim() || 'Yo',
        color: employeeColor,
        isActive: true,
      }
      await employeeMutations.create.mutateAsync(input)
      setStep(3)
      return
    }
    if (step === 3) {
      for (const service of services) {
        if (!service.include) continue
        const input: ServiceInput = {
          name: service.name.trim() || 'Servicio',
          durationMin: service.durationMin,
          priceCUP: service.priceCUP,
          priceUSD: service.priceUSD,
          isActive: true,
        }
        await serviceMutations.create.mutateAsync(input)
      }
      setStep(4)
      return
    }
    if (step === 4) {
      await finish()
    }
  }

  const publicUrl = business ? `${window.location.origin}/r/${business.slug}` : ''

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center gap-2" aria-label="Progreso del onboarding">
        {STEP_TITLES.map((title, index) => (
          <div
            key={title}
            className={`h-1.5 flex-1 rounded-full ${index <= step ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-700'}`}
          />
        ))}
      </div>

      <Card title={`Paso ${step + 1} de 5 — ${STEP_TITLES[step]}`}>
        {step === 0 && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              En 3 pasos tu agenda queda lista para recibir clientes:
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Configuras tus <strong>horarios</strong> de atención.</li>
              <li>Añades tu primer <strong>empleado</strong> (o marcas que trabajas solo).</li>
              <li>Cargas tus <strong>servicios</strong> con precios y compartes tu <strong>QR</strong>.</li>
            </ol>
            <p className="text-slate-500 dark:text-slate-400">
              Todo lo que crees aquí lo puedes editar después en Ajustes.
            </p>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Marca los días que atiendes y el horario de entrada/salida.
            </p>
            {DAYS.map((day, index) => (
              <div key={day} className="flex flex-wrap items-center gap-3">
                <label className="flex w-32 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={days[index].isActive}
                    onChange={(e) =>
                      setDays(days.map((d, i) => (i === index ? { ...d, isActive: e.target.checked } : d)))
                    }
                  />
                  {day}
                </label>
                <Input
                  type="time"
                  aria-label={`Apertura ${day}`}
                  value={days[index].openTime}
                  disabled={!days[index].isActive}
                  onChange={(e) =>
                    setDays(days.map((d, i) => (i === index ? { ...d, openTime: e.target.value } : d)))
                  }
                />
                <Input
                  type="time"
                  aria-label={`Cierre ${day}`}
                  value={days[index].closeTime}
                  disabled={!days[index].isActive}
                  onChange={(e) =>
                    setDays(days.map((d, i) => (i === index ? { ...d, closeTime: e.target.value } : d)))
                  }
                />
              </div>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
              Trabajo solo (crea un empleado "Yo")
            </label>
            {!solo && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1">
                  <label htmlFor="onb-employee-name" className="mb-1 block text-sm font-medium">
                    Nombre del empleado
                  </label>
                  <Input
                    id="onb-employee-name"
                    value={employeeName}
                    placeholder="Ej: Carlos"
                    onChange={(e) => setEmployeeName(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="onb-employee-color" className="mb-1 block text-sm font-medium">
                    Color en la agenda
                  </label>
                  <input
                    id="onb-employee-color"
                    type="color"
                    value={employeeColor}
                    onChange={(e) => setEmployeeColor(e.target.value)}
                    className="h-10 w-16 cursor-pointer rounded border border-slate-300 dark:border-slate-600"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Precargamos 3 servicios típicos: edita precios y duración, o desmarca los que no necesites.
            </p>
            {services.map((service, index) => (
              <div key={index} className="flex flex-wrap items-end gap-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={service.include}
                    onChange={(e) =>
                      setServices(services.map((s, i) => (i === index ? { ...s, include: e.target.checked } : s)))
                    }
                  />
                  Incluir
                </label>
                <div className="min-w-40 flex-1">
                  <label className="mb-1 block text-sm font-medium" htmlFor={`onb-svc-name-${index}`}>
                    Nombre
                  </label>
                  <Input
                    id={`onb-svc-name-${index}`}
                    value={service.name}
                    onChange={(e) =>
                      setServices(services.map((s, i) => (i === index ? { ...s, name: e.target.value } : s)))
                    }
                  />
                </div>
                <div className="w-24">
                  <label className="mb-1 block text-sm font-medium" htmlFor={`onb-svc-dur-${index}`}>
                    Minutos
                  </label>
                  <Input
                    id={`onb-svc-dur-${index}`}
                    type="number"
                    min={5}
                    max={480}
                    value={service.durationMin}
                    onChange={(e) =>
                      setServices(
                        services.map((s, i) => (i === index ? { ...s, durationMin: Number(e.target.value) } : s)),
                      )
                    }
                  />
                </div>
                <div className="w-28">
                  <label className="mb-1 block text-sm font-medium" htmlFor={`onb-svc-price-${index}`}>
                    Precio CUP
                  </label>
                  <Input
                    id={`onb-svc-price-${index}`}
                    type="number"
                    min={0}
                    value={service.priceCUP}
                    onChange={(e) =>
                      setServices(
                        services.map((s, i) => (i === index ? { ...s, priceCUP: Number(e.target.value) } : s)),
                      )
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Imprime este QR y pégalo en tu local. Tus clientes podrán reservar sin llamar.
            </p>
            {qrQuery.data ? (
              <img src={qrQuery.data} alt={`QR de reservas de ${business?.name}`} className="mx-auto h-56 w-56" />
            ) : (
              <div className="mx-auto h-56 w-56 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
            )}
            <p className="break-all text-sm font-medium text-brand-700 dark:text-brand-300">{publicUrl}</p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep(step - 1)}>
              Atrás
            </Button>
          )}
          <div className="ml-auto flex gap-3">
            <Button variant="ghost" onClick={() => void skip()} disabled={finishing}>
              Saltar
            </Button>
            <Button onClick={() => void next()} disabled={finishing}>
              {step === 4 ? 'Finalizar' : 'Continuar'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
