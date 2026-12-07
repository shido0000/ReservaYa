import { prisma } from '../../lib/prisma'

function csvEscape(value: string): string {
  if (/[",\n;]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

function two(n: number): string {
  return String(n).padStart(2, '0')
}

export async function appointmentsCsv(businessId: string, options: {
  from: Date
  to: Date
  employeeId?: string
}): Promise<string> {
  const appointments = await prisma.appointment.findMany({
    where: {
      businessId,
      startAt: { gte: options.from, lt: options.to },
      ...(options.employeeId ? { employeeId: options.employeeId } : {}),
    },
    include: { client: true, employee: true, service: true },
    orderBy: { startAt: 'asc' },
  })

  const header = ['fecha', 'hora', 'cliente', 'telefono', 'empleado', 'servicio', 'duracion', 'estado', 'precio']
  const rows = appointments.map((appointment) => {
    const start = appointment.startAt
    return [
      `${start.getUTCFullYear()}-${two(start.getUTCMonth() + 1)}-${two(start.getUTCDate())}`,
      `${two(start.getUTCHours())}:${two(start.getUTCMinutes())}`,
      appointment.client.name,
      appointment.client.phone,
      appointment.employee.name,
      appointment.service.name,
      String(appointment.durationMin),
      appointment.status,
      String(appointment.paidCUP ?? appointment.priceCUP),
    ].map(csvEscape).join(',')
  })

  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`
}
