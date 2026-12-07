import { useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Table, type Column } from '../../components/ui/Table'
import { useAppointments } from '../../hooks/useAppointments'
import { useToast } from '../../hooks/useToast'
import { api } from '../../lib/api'
import { addDays, parseDateOnly, toDateOnly } from '../../lib/date'
import { formatMoney } from '../../lib/format'

interface EmployeeRevenue {
  id: string
  name: string
  count: number
  revenue: number
}

interface ServiceCount {
  id: string
  name: string
  count: number
  revenue: number
}

export function ReportsPage() {
  const today = toDateOnly(new Date())
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [exporting, setExporting] = useState(false)
  const toast = useToast()

  const fromIso = `${from}T00:00:00.000Z`
  const toIso = `${toDateOnly(addDays(parseDateOnly(to), 1))}T00:00:00.000Z`
  const { data, isLoading } = useAppointments({ from: fromIso, to: toIso })
  const items = useMemo(() => data?.items ?? [], [data])

  const attended = items.filter((appointment) => appointment.status === 'ATTENDED')
  const noShows = items.filter((appointment) => appointment.status === 'NO_SHOW')
  const revenue = attended.reduce(
    (sum, appointment) => sum + (appointment.paidCUP ?? appointment.priceCUP),
    0,
  )
  const noShowRate = items.length > 0 ? Math.round((noShows.length / items.length) * 100) : 0

  const dayCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const appointment of items) {
      const day = appointment.startAt.slice(0, 10)
      counts.set(day, (counts.get(day) ?? 0) + 1)
    }
    const days: { day: string; count: number }[] = []
    let cursor = parseDateOnly(from)
    const end = parseDateOnly(to)
    let guard = 0
    while (cursor.getTime() <= end.getTime() && guard < 92) {
      const key = toDateOnly(cursor)
      days.push({ day: key, count: counts.get(key) ?? 0 })
      cursor = addDays(cursor, 1)
      guard += 1
    }
    return days
  }, [items, from, to])
  const maxCount = Math.max(1, ...dayCounts.map((entry) => entry.count))

  const revenueByEmployee = useMemo(() => {
    const map = new Map<string, EmployeeRevenue>()
    for (const appointment of attended) {
      const current = map.get(appointment.employeeId) ?? {
        id: appointment.employeeId,
        name: appointment.employee.name,
        count: 0,
        revenue: 0,
      }
      current.count += 1
      current.revenue += appointment.paidCUP ?? appointment.priceCUP
      map.set(appointment.employeeId, current)
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue)
  }, [attended])

  const topServices = useMemo(() => {
    const map = new Map<string, ServiceCount>()
    for (const appointment of items) {
      const current = map.get(appointment.serviceId) ?? {
        id: appointment.serviceId,
        name: appointment.service.name,
        count: 0,
        revenue: 0,
      }
      current.count += 1
      current.revenue += appointment.paidCUP ?? appointment.priceCUP
      map.set(appointment.serviceId, current)
    }
    return [...map.values()].sort((a, b) => b.count - a.count)
  }, [items])

  const employeeColumns: Column<EmployeeRevenue>[] = [
    { key: 'name', header: 'Empleado', render: (row) => row.name },
    { key: 'count', header: 'Citas atendidas', render: (row) => row.count },
    { key: 'revenue', header: 'Ingresos', render: (row) => formatMoney(row.revenue) },
  ]

  const serviceColumns: Column<ServiceCount>[] = [
    { key: 'name', header: 'Servicio', render: (row) => row.name },
    { key: 'count', header: 'Veces solicitado', render: (row) => row.count },
    { key: 'revenue', header: 'Ingresos', render: (row) => formatMoney(row.revenue) },
  ]

  const handleExport = async () => {
    setExporting(true)
    try {
      const response = await api.get('/api/v1/reports/appointments.csv', {
        params: { from: fromIso, to: toIso },
        responseType: 'blob',
      })
      const url = URL.createObjectURL(response.data as Blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `citas-${from}_${to}.csv`
      anchor.click()
      URL.revokeObjectURL(url)
      toast.success('CSV exportado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el CSV')
    } finally {
      setExporting(false)
    }
  }

  const stats = [
    { label: 'Citas totales', value: String(items.length) },
    { label: 'Atendidas', value: String(attended.length) },
    { label: 'No asistieron', value: String(noShows.length) },
    { label: 'Ingresos', value: formatMoney(revenue) },
  ]

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Reportes</h1>
        <Button variant="secondary" loading={exporting} onClick={handleExport}>
          Exportar CSV
        </Button>
      </header>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Desde" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="Hasta" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {stat.label}
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-800 dark:text-slate-100">
              {stat.value}
            </p>
          </Card>
        ))}
      </div>

      <Card title="Citas por día">
        {isLoading ? (
          <p className="text-sm text-slate-500">Cargando…</p>
        ) : dayCounts.length === 0 ? (
          <p className="text-sm text-slate-500">Sin datos en el rango.</p>
        ) : (
          <div className="flex h-40 items-end gap-1" data-testid="bar-chart">
            {dayCounts.map((entry) => (
              <div
                key={entry.day}
                className="flex flex-1 flex-col items-center justify-end"
                title={`${entry.day}: ${entry.count} citas`}
              >
                <div
                  className="w-full rounded-t bg-brand-500"
                  style={{ height: `${(entry.count / maxCount) * 100}%`, minHeight: entry.count > 0 ? 4 : 0 }}
                />
              </div>
            ))}
          </div>
        )}
        <div className="mt-1 flex justify-between text-[10px] text-slate-400">
          <span>{from}</span>
          <span>{to}</span>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Tasa de no-shows: <strong>{noShowRate}%</strong>
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Ingresos por empleado">
          {revenueByEmployee.length === 0 ? (
            <p className="text-sm text-slate-500">Sin citas atendidas en el rango.</p>
          ) : (
            <Table columns={employeeColumns} rows={revenueByEmployee} rowKey={(row) => row.id} />
          )}
        </Card>
        <Card title="Servicios más solicitados">
          {topServices.length === 0 ? (
            <p className="text-sm text-slate-500">Sin citas en el rango.</p>
          ) : (
            <Table columns={serviceColumns} rows={topServices.slice(0, 10)} rowKey={(row) => row.id} />
          )}
        </Card>
      </div>
    </div>
  )
}
