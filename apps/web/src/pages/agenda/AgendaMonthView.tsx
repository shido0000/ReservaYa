import type { AppointmentWithRefs } from '../../types/api'
import type { Employee } from '@reservaya/shared'

const DAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export function AgendaMonthView({
  month,
  appointments,
  employees,
  onDayClick,
}: {
  month: string
  appointments: AppointmentWithRefs[]
  employees: Employee[]
  onDayClick: (date: string) => void
}) {
  const first = new Date(`${month}-01T00:00:00.000Z`)
  const leading = (first.getUTCDay() + 6) % 7
  const daysInMonth = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0,
  ).getUTCDate()

  const cells: (string | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1
      return `${month}-${String(day).padStart(2, '0')}`
    }),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const today = new Date().toISOString().slice(0, 10)

  return (
    <div data-testid="agenda-month-view">
      <div className="grid grid-cols-7 gap-1">
        {DAY_LABELS.map((label) => (
          <div
            key={label}
            className="px-1 py-1 text-center text-xs font-semibold text-slate-400"
          >
            {label}
          </div>
        ))}
        {cells.map((day, index) => {
          if (!day) return <div key={`empty-${index}`} className="min-h-20 rounded bg-slate-50 dark:bg-slate-800/40" />
          const dayAppointments = appointments.filter((appointment) =>
            appointment.startAt.startsWith(day),
          )
          const employeeColors = employees.map((employee) => employee.color)
          const dots = Array.from(
            new Set(
              dayAppointments.map(
                (appointment) =>
                  employees.find((employee) => employee.id === appointment.employeeId)?.color ??
                  appointment.employee.color,
              ),
            ),
          )
          return (
            <button
              key={day}
              type="button"
              onClick={() => onDayClick(day)}
              className={`min-h-20 rounded border p-1 text-left transition-colors hover:border-brand-400 dark:hover:border-brand-500 ${
                day === today
                  ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-900/20'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <span className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {Number(day.slice(8))}
                </span>
                {dayAppointments.length > 0 && (
                  <span className="rounded-full bg-brand-100 px-1.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-900/60 dark:text-brand-300">
                    {dayAppointments.length}
                  </span>
                )}
              </span>
              <span className="mt-1 flex flex-wrap gap-0.5">
                {dots.map((color, dotIndex) => (
                  <span
                    key={`${day}-${dotIndex}`}
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: employeeColors.includes(color) ? color : '#3B82F6',
                    }}
                    aria-hidden="true"
                  />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
