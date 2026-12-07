import type { DragEvent, MouseEvent } from 'react'
import type { AppointmentWithRefs } from '../../types/api'
import type { Employee } from '@reservaya/shared'

const HOUR_START = 8
const HOUR_END = 20
const HOUR_HEIGHT = 48
const TOTAL_MINUTES = (HOUR_END - HOUR_START) * 60

function slotFromOffset(date: string, y: number): string {
  const raw = Math.floor(((y / HOUR_HEIGHT) * 60) / 30) * 30
  const minutes = Math.max(0, Math.min(TOTAL_MINUTES - 30, raw))
  const h = HOUR_START + Math.floor(minutes / 60)
  const m = minutes % 60
  return `${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`
}

function offsetFor(startAt: string, date: string): number | null {
  if (!startAt.startsWith(date)) return null
  const h = Number(startAt.slice(11, 13))
  const m = Number(startAt.slice(14, 16))
  return ((h - HOUR_START) * 60 + m) * (HOUR_HEIGHT / 60)
}

export function AgendaDayView({
  date,
  employees,
  appointments,
  onCreateAt,
  onSelect,
  onMove,
}: {
  date: string
  employees: Employee[]
  appointments: AppointmentWithRefs[]
  onCreateAt: (employeeId: string, startAt: string) => void
  onSelect: (appointment: AppointmentWithRefs) => void
  onMove: (appointmentId: string, startAt: string, employeeId: string) => void
}) {
  const hours = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i)

  const handleColumnClick = (event: MouseEvent<HTMLDivElement>, employeeId: string) => {
    if ((event.target as HTMLElement).closest('[data-appointment]')) return
    const rect = event.currentTarget.getBoundingClientRect()
    const startAt = slotFromOffset(date, event.clientY - rect.top)
    onCreateAt(employeeId, startAt)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>, employeeId: string) => {
    event.preventDefault()
    const id = event.dataTransfer.getData('text/plain')
    if (!id) return
    const rect = event.currentTarget.getBoundingClientRect()
    const startAt = slotFromOffset(date, event.clientY - rect.top)
    onMove(id, startAt, employeeId)
  }

  return (
    <div className="overflow-x-auto" data-testid="agenda-day-view">
      <div className="min-w-[640px]">
        <div
          className="grid border-b border-slate-200 dark:border-slate-700"
          style={{ gridTemplateColumns: `56px repeat(${employees.length}, minmax(0, 1fr))` }}
        >
          <div className="px-2 py-2 text-xs font-semibold text-slate-400">Hora</div>
          {employees.map((employee) => (
            <div key={employee.id} className="flex items-center gap-2 px-2 py-2">
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ backgroundColor: employee.color }}
                aria-hidden="true"
              />
              <span className="truncate text-sm font-medium">{employee.name}</span>
            </div>
          ))}
        </div>
        <div
          className="grid"
          style={{ gridTemplateColumns: `56px repeat(${employees.length}, minmax(0, 1fr))` }}
        >
          <div>
            {hours.map((hour) => (
              <div
                key={hour}
                className="pr-2 text-right text-xs text-slate-400"
                style={{ height: HOUR_HEIGHT }}
              >
                {String(hour).padStart(2, '0')}:00
              </div>
            ))}
          </div>
          {employees.map((employee) => {
            const dayAppointments = appointments.filter(
              (appointment) => appointment.employeeId === employee.id,
            )
            return (
              <div
                key={employee.id}
                data-testid={`agenda-column-${employee.id}`}
                className="relative border-l border-slate-200 dark:border-slate-700"
                style={{ height: HOUR_HEIGHT * (HOUR_END - HOUR_START) }}
                onClick={(event) => handleColumnClick(event, employee.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => handleDrop(event, employee.id)}
              >
                {hours.map((hour) => (
                  <div
                    key={hour}
                    className="border-t border-slate-100 dark:border-slate-800"
                    style={{ height: HOUR_HEIGHT }}
                  />
                ))}
                {dayAppointments.map((appointment) => {
                  const top = offsetFor(appointment.startAt, date)
                  if (top === null || top < 0) return null
                  const height = Math.max(20, (appointment.durationMin * HOUR_HEIGHT) / 60)
                  return (
                    <button
                      key={appointment.id}
                      type="button"
                      data-appointment
                      draggable
                      onDragStart={(event) =>
                        event.dataTransfer.setData('text/plain', appointment.id)
                      }
                      onClick={(event) => {
                        event.stopPropagation()
                        onSelect(appointment)
                      }}
                      className="absolute left-1 right-1 z-10 overflow-hidden rounded-md px-1.5 py-1 text-left text-[11px] leading-tight text-white shadow-sm hover:opacity-90"
                      style={{
                        top,
                        height,
                        backgroundColor: appointment.employee.color || employee.color,
                      }}
                      title={`${appointment.client.name} · ${appointment.service.name}`}
                    >
                      <span className="block font-semibold">
                        {appointment.startAt.slice(11, 16)} {appointment.client.name}
                      </span>
                      <span className="block truncate opacity-90">{appointment.service.name}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
