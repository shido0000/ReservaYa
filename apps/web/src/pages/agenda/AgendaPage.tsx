import { useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { Tabs } from '../../components/ui/Tabs'
import { useEmployees } from '../../hooks/useEmployees'
import { useAppointments, useAppointmentMutations } from '../../hooks/useAppointments'
import { useToast } from '../../hooks/useToast'
import { useSync } from '../../hooks/useSync'
import { addDays, parseDateOnly, toDateOnly } from '../../lib/date'
import { AppointmentModal, type AppointmentModalDefaults } from './AppointmentModal'
import { AppointmentDetail } from './AppointmentDetail'
import { AgendaDayView } from './AgendaDayView'
import { AgendaWeekView } from './AgendaWeekView'
import { AgendaMonthView } from './AgendaMonthView'
import { RescheduleDialog } from './RescheduleDialog'
import { ConflictsPanel } from './ConflictsPanel'
import type { AppointmentWithRefs } from '../../types/api'

type View = 'day' | 'week' | 'month'

const tabs = [
  { id: 'day', label: 'Día' },
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mes' },
]

function weekStartOf(date: string): string {
  const dow = parseDateOnly(date).getUTCDay()
  const shift = (dow + 6) % 7
  return toDateOnly(addDays(parseDateOnly(date), -shift))
}

export function AgendaPage() {
  const [view, setView] = useState<View>('day')
  const [date, setDate] = useState(toDateOnly(new Date()))
  const [employeeId, setEmployeeId] = useState('')
  const [creating, setCreating] = useState<AppointmentModalDefaults | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentWithRefs | null>(null)
  const { reschedule } = useAppointmentMutations()
  const toast = useToast()
  const { online, pending } = useSync()

  const { data: employees } = useEmployees()
  const activeEmployees = useMemo(
    () => (employees ?? []).filter((employee) => employee.isActive),
    [employees],
  )

  const range = useMemo(() => {
    if (view === 'day') {
      return {
        from: `${date}T00:00:00.000Z`,
        to: `${toDateOnly(addDays(parseDateOnly(date), 1))}T00:00:00.000Z`,
      }
    }
    if (view === 'week') {
      const start = weekStartOf(date)
      return {
        from: `${start}T00:00:00.000Z`,
        to: `${toDateOnly(addDays(parseDateOnly(start), 7))}T00:00:00.000Z`,
      }
    }
    const monthStart = parseDateOnly(`${date.slice(0, 7)}-01`)
    const nextMonth = toDateOnly(addDays(parseDateOnly(toDateOnly(monthStart).slice(0, 7) + '-15'), 31))
    return {
      from: `${toDateOnly(monthStart)}T00:00:00.000Z`,
      to: `${nextMonth.slice(0, 7)}-01T00:00:00.000Z`,
    }
  }, [view, date])

  const { data, isLoading } = useAppointments({
    from: range.from,
    to: range.to,
    employeeId: employeeId || undefined,
  })
  const items = data?.items ?? []
  const conflicts = items.filter((appointment) => appointment.status === 'CONFLICTED')
  const selected = items.find((appointment) => appointment.id === selectedId) ?? null

  const columns =
    employeeId && view === 'day'
      ? activeEmployees.filter((employee) => employee.id === employeeId)
      : activeEmployees

  const shiftDate = (direction: 1 | -1) => {
    if (view === 'day') setDate((current) => toDateOnly(addDays(parseDateOnly(current), direction)))
    else if (view === 'week')
      setDate((current) => toDateOnly(addDays(parseDateOnly(current), direction * 7)))
    else {
      const month = date.slice(0, 7)
      const target = new Date(`${month}-15T00:00:00.000Z`)
      target.setUTCMonth(target.getUTCMonth() + direction)
      setDate(toDateOnly(target).slice(0, 7) + '-01')
    }
  }

  const handleMove = async (appointmentId: string, startAt: string, employee: string) => {
    try {
      await reschedule.mutateAsync({ id: appointmentId, startAt, employeeId: employee })
      toast.success('Cita reprogramada')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo reprogramar la cita')
    }
  }

  const rangeLabel =
    view === 'day'
      ? date
      : view === 'week'
        ? `Semana del ${weekStartOf(date)}`
        : date.slice(0, 7)

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Agenda</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filtrar por empleado"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="w-44"
          >
            <option value="">Todos los empleados</option>
            {activeEmployees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => shiftDate(-1)}
            aria-label="Anterior"
          >
            ←
          </Button>
          <span className="min-w-32 text-center text-sm font-medium text-slate-600 dark:text-slate-300">
            {rangeLabel}
          </span>
          <Button variant="secondary" size="sm" onClick={() => shiftDate(1)} aria-label="Siguiente">
            →
          </Button>
          <Button onClick={() => setCreating({})}>Nueva cita</Button>
        </div>
      </header>

      {!online && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-200">
          Modo offline: viendo datos locales{pending > 0 ? `, ${pending} cambios pendientes de sincronizar` : ''}.
        </div>
      )}

      <ConflictsPanel items={conflicts} onReschedule={setRescheduleTarget} />

      <Tabs tabs={tabs} active={view} onChange={(id) => setView(id as View)} />

      <Card>
        {isLoading ? (
          <p className="p-4 text-sm text-slate-500">Cargando agenda…</p>
        ) : view === 'day' ? (
          columns.length === 0 ? (
            <p className="p-4 text-sm text-slate-500 dark:text-slate-400">
              No hay empleados activos. Crea al menos uno para usar la agenda.
            </p>
          ) : (
            <AgendaDayView
              date={date}
              employees={columns}
              appointments={items}
              onCreateAt={(employee, startAt) => setCreating({ employeeId: employee, startAt })}
              onSelect={(appointment) => setSelectedId(appointment.id)}
              onMove={handleMove}
            />
          )
        ) : view === 'week' ? (
          <AgendaWeekView
            weekStart={weekStartOf(date)}
            appointments={items}
            employees={activeEmployees}
            onDayClick={(day) => {
              setDate(day)
              setView('day')
            }}
            onSelect={(appointment) => setSelectedId(appointment.id)}
          />
        ) : (
          <AgendaMonthView
            month={date.slice(0, 7)}
            appointments={items}
            employees={activeEmployees}
            onDayClick={(day) => {
              setDate(day)
              setView('day')
            }}
          />
        )}
      </Card>

      <AppointmentModal
        open={creating !== null}
        defaults={creating ?? undefined}
        onClose={() => setCreating(null)}
      />

      <AppointmentDetail
        appointment={selected}
        onClose={() => setSelectedId(null)}
        onReschedule={setRescheduleTarget}
      />

      <RescheduleDialog
        appointment={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
      />
    </div>
  )
}
