import { addDays, parseDateOnly, toDateOnly } from '../../lib/date'
import type { AppointmentWithRefs } from '../../types/api'
import type { Employee } from '@reservaya/shared'

const DAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export function AgendaWeekView({
  weekStart,
  appointments,
  employees,
  onDayClick,
  onSelect,
}: {
  weekStart: string
  appointments: AppointmentWithRefs[]
  employees: Employee[]
  onDayClick: (date: string) => void
  onSelect: (appointment: AppointmentWithRefs) => void
}) {
  const days = Array.from({ length: 7 }, (_, i) =>
    toDateOnly(addDays(parseDateOnly(weekStart), i)),
  )

  return (
    <div className="overflow-x-auto" data-testid="agenda-week-view">
      <div className="grid min-w-[720px] grid-cols-7 gap-2">
        {days.map((day, index) => {
          const dayAppointments = appointments
            .filter((appointment) => appointment.startAt.startsWith(day))
            .sort((a, b) => a.startAt.localeCompare(b.startAt))
          return (
            <div
              key={day}
              className="rounded-md border border-slate-200 dark:border-slate-700"
            >
              <button
                type="button"
                onClick={() => onDayClick(day)}
                className="block w-full border-b border-slate-200 px-2 py-1.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {DAY_LABELS[index]} {day.slice(8)}
              </button>
              <div
                className="space-y-1 p-1.5"
                onClick={() => onDayClick(day)}
                role="presentation"
              >
                {dayAppointments.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-slate-400">Sin citas</p>
                ) : (
                  dayAppointments.map((appointment) => {
                    const employee = employees.find((e) => e.id === appointment.employeeId)
                    return (
                      <button
                        key={appointment.id}
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          onSelect(appointment)
                        }}
                        className="block w-full truncate rounded px-1.5 py-1 text-left text-[11px] text-white"
                        style={{ backgroundColor: appointment.employee.color || employee?.color }}
                        title={`${appointment.startAt.slice(11, 16)} ${appointment.client.name} · ${appointment.service.name}`}
                      >
                        {appointment.startAt.slice(11, 16)} {appointment.client.name}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
