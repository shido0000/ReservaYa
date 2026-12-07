import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { Skeleton } from '../../components/ui/Skeleton'
import { useEmployees } from '../../hooks/useEmployees'
import { useScheduleMutations, useSchedules } from '../../hooks/useSchedules'
import { useToast } from '../../hooks/useToast'
import type { Schedule } from '@reservaya/shared'

const DAYS: { day: number; label: string }[] = [
  { day: 1, label: 'Lunes' },
  { day: 2, label: 'Martes' },
  { day: 3, label: 'Miércoles' },
  { day: 4, label: 'Jueves' },
  { day: 5, label: 'Viernes' },
  { day: 6, label: 'Sábado' },
  { day: 0, label: 'Domingo' },
]

function ScheduleRow({
  day,
  label,
  schedule,
  onSave,
  saving,
}: {
  day: number
  label: string
  schedule: Schedule | undefined
  onSave: (input: {
    day: number
    openTime: string
    closeTime: string
    isActive: boolean
    id?: string
  }) => void
  saving: boolean
}) {
  const [openTime, setOpenTime] = useState(schedule?.openTime ?? '09:00')
  const [closeTime, setCloseTime] = useState(schedule?.closeTime ?? '18:00')

  useEffect(() => {
    setOpenTime(schedule?.openTime ?? '09:00')
    setCloseTime(schedule?.closeTime ?? '18:00')
  }, [schedule])

  const dirty =
    !schedule || schedule.openTime !== openTime || schedule.closeTime !== closeTime

  return (
    <tr>
      <td className="px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">{label}</td>
      <td className="px-3 py-2">
        {schedule ? (
          <span className="inline-flex items-center gap-2 text-sm">
            <span
              className={`h-2 w-2 rounded-full ${schedule.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`}
            />
            {schedule.isActive ? 'Activo' : 'Cerrado'}
          </span>
        ) : (
          <span className="text-sm text-slate-400">Sin horario</span>
        )}
      </td>
      <td className="px-3 py-2">
        <input
          type="time"
          aria-label={`Apertura ${label}`}
          value={openTime}
          onChange={(e) => setOpenTime(e.target.value)}
          className="block rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600 dark:bg-slate-900 dark:ring-slate-600"
        />
      </td>
      <td className="px-3 py-2">
        <input
          type="time"
          aria-label={`Cierre ${label}`}
          value={closeTime}
          onChange={(e) => setCloseTime(e.target.value)}
          className="block rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600 dark:bg-slate-900 dark:ring-slate-600"
        />
      </td>
      <td className="px-3 py-2 text-right">
        <span className="flex justify-end gap-2">
          {schedule && (
            <Button
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() =>
                onSave({
                  day,
                  openTime: schedule.openTime,
                  closeTime: schedule.closeTime,
                  isActive: !schedule.isActive,
                  id: schedule.id,
                })
              }
            >
              {schedule.isActive ? 'Cerrar' : 'Abrir'}
            </Button>
          )}
          <Button
            size="sm"
            disabled={saving || !dirty}
            onClick={() =>
              onSave({
                day,
                openTime,
                closeTime,
                isActive: schedule?.isActive ?? true,
                id: schedule?.id,
              })
            }
          >
            Guardar
          </Button>
        </span>
      </td>
    </tr>
  )
}

export function SchedulesPage() {
  const [employeeId, setEmployeeId] = useState('')
  const { data: employees } = useEmployees()
  const { data: schedules, isLoading } = useSchedules(employeeId ? employeeId : undefined)
  const { save } = useScheduleMutations()
  const toast = useToast()

  const byDay = new Map<number, Schedule>()
  for (const schedule of schedules ?? []) {
    byDay.set(schedule.dayOfWeek, schedule)
  }

  const handleSave = async (input: {
    day: number
    openTime: string
    closeTime: string
    isActive: boolean
    id?: string
  }) => {
    try {
      await save.mutateAsync({
        ...(input.id ? { id: input.id } : {}),
        ...(employeeId ? { employeeId } : {}),
        dayOfWeek: input.day,
        openTime: input.openTime,
        closeTime: input.closeTime,
        isActive: input.isActive,
      })
      toast.success('Horario guardado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el horario')
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Horarios</h1>
          <Link to="/settings" className="text-xs text-brand-600 hover:underline dark:text-brand-400">
            ← Volver a ajustes
          </Link>
        </div>
        <Select
          label="Empleado"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="w-56"
        >
          <option value="">Horario del negocio</option>
          {(employees ?? []).map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
            </option>
          ))}
        </Select>
      </header>

      <Card>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700">
              <thead>
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Día</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Estado</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Apertura</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Cierre</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {DAYS.map(({ day, label }) => (
                  <ScheduleRow
                    key={day}
                    day={day}
                    label={label}
                    schedule={byDay.get(day)}
                    onSave={handleSave}
                    saving={save.isPending}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        El horario del negocio aplica a todos los empleados sin horario propio. Los empleados con
        horario propio tienen prioridad sobre el horario general.
      </p>
    </div>
  )
}
