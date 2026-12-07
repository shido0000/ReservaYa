import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import type { PublicService, PublicEmployee } from './PublicBookingPage'

/* ---------- Paso 1: servicio ---------- */

export function ServiceCards({
  services,
  value,
  onSelect,
}: {
  services: PublicService[]
  value: string
  onSelect: (serviceId: string) => void
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold">1. Elige un servicio</h2>
      <div className="space-y-2">
        {services.map((service) => (
          <button
            key={service.id}
            type="button"
            onClick={() => onSelect(service.id)}
            aria-pressed={value === service.id}
            className={`flex w-full items-center justify-between rounded-xl border-2 bg-white px-4 py-4 text-left transition-colors ${
              value === service.id
                ? 'border-brand-600 bg-brand-50'
                : 'border-slate-200 hover:border-brand-300'
            }`}
          >
            <span>
              <span className="block text-base font-semibold">{service.name}</span>
              <span className="block text-sm text-slate-500">{service.durationMin} min</span>
            </span>
            <span className="text-base font-bold text-brand-700">
              ${service.priceCUP.toLocaleString('es-CU')}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------- Paso 2: empleado ---------- */

export function EmployeeCards({
  employees,
  value,
  onSelect,
}: {
  employees: PublicEmployee[]
  value: string
  onSelect: (employeeId: string) => void
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-base font-bold">2. Elige profesional</h2>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => onSelect('')}
          aria-pressed={value === ''}
          className={`flex w-full items-center gap-3 rounded-xl border-2 bg-white px-4 py-4 text-left transition-colors ${
            value === ''
              ? 'border-brand-600 bg-brand-50'
              : 'border-slate-200 hover:border-brand-300'
          }`}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-lg">
            ✨
          </span>
          <span className="text-base font-semibold">Cualquiera disponible</span>
        </button>
        {employees.map((employee) => (
          <button
            key={employee.id}
            type="button"
            onClick={() => onSelect(employee.id)}
            aria-pressed={value === employee.id}
            className={`flex w-full items-center gap-3 rounded-xl border-2 bg-white px-4 py-4 text-left transition-colors ${
              value === employee.id
                ? 'border-brand-600 bg-brand-50'
                : 'border-slate-200 hover:border-brand-300'
            }`}
          >
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold text-white"
              style={{ backgroundColor: employee.color }}
            >
              {employee.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="text-base font-semibold">{employee.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------- Paso 3: fecha + slots ---------- */

export interface SlotGroups {
  morning: { startAt: string; label: string }[]
  afternoon: { startAt: string; label: string }[]
}

export function groupSlots(slots: { startAt: string; available: boolean }[]): SlotGroups {
  const morning: { startAt: string; label: string }[] = []
  const afternoon: { startAt: string; label: string }[] = []
  for (const slot of slots) {
    if (!slot.available) continue
    const hour = Number(slot.startAt.slice(11, 13))
    const target = hour < 12 ? morning : afternoon
    target.push({ startAt: slot.startAt, label: slot.startAt.slice(11, 16) })
  }
  return { morning, afternoon }
}

export function SlotPicker({
  date,
  minDate,
  maxDate,
  onDateChange,
  groups,
  loading,
  value,
  onSelect,
}: {
  date: string
  minDate: string
  maxDate: string
  onDateChange: (date: string) => void
  groups: SlotGroups
  loading: boolean
  value: string
  onSelect: (startAt: string) => void
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold">3. Elige fecha y hora</h2>
      <div>
        <label htmlFor="public-date" className="mb-1 block text-sm font-medium text-slate-700">
          Fecha (próximos 30 días)
        </label>
        <input
          id="public-date"
          type="date"
          value={date}
          min={minDate}
          max={maxDate}
          onChange={(e) => onDateChange(e.target.value)}
          className="block w-full rounded-lg border-2 border-slate-200 px-3 py-3 text-base focus:border-brand-600 focus:outline-none"
        />
      </div>

      {loading ? (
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
                    onClick={() => onSelect(slot.startAt)}
                    aria-pressed={value === slot.startAt}
                    className={`rounded-lg border-2 py-3 text-base font-semibold ${
                      value === slot.startAt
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
                    onClick={() => onSelect(slot.startAt)}
                    aria-pressed={value === slot.startAt}
                    className={`rounded-lg border-2 py-3 text-base font-semibold ${
                      value === slot.startAt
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
    </div>
  )
}

/* ---------- Paso 4: datos del cliente ---------- */

export function ClientForm({
  name,
  phone,
  website,
  errors,
  loading,
  submitLabel = 'Confirmar reserva',
  onChange,
  onSubmit,
}: {
  name: string
  phone: string
  website: string
  errors: Record<string, string>
  loading: boolean
  submitLabel?: string
  onChange: (field: 'name' | 'phone' | 'website', value: string) => void
  onSubmit: () => void
}) {
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
      noValidate
    >
      <h2 className="text-base font-bold">4. Tus datos</h2>
      <Input
        label="Nombre"
        value={name}
        onChange={(e) => onChange('name', e.target.value)}
        error={errors.name}
        autoComplete="name"
      />
      <Input
        label="Teléfono"
        placeholder="+53 51234567"
        inputMode="tel"
        value={phone}
        onChange={(e) => onChange('phone', e.target.value)}
        error={errors.phone}
        autoComplete="tel"
      />
      {/* Honeypot anti-bots: invisible para humanos */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input
          id="website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => onChange('website', e.target.value)}
        />
      </div>
      <Button type="submit" loading={loading} className="w-full py-3 text-base">
        {submitLabel}
      </Button>
    </form>
  )
}
