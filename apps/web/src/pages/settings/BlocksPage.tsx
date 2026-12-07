import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, type Column } from '../../components/ui/Table'
import { Textarea } from '../../components/ui/Textarea'
import { useBlocks, useBlockMutations } from '../../hooks/useBlocks'
import { useEmployees } from '../../hooks/useEmployees'
import { useToast } from '../../hooks/useToast'
import { formatIsoDateTime } from '../../lib/date'
import type { Block } from '@reservaya/shared'

function toIso(value: string, endOfDay = false): string {
  if (!value) return ''
  return endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
}

export function BlocksPage() {
  const today = new Date().toISOString().slice(0, 10)
  const [employeeFilter, setEmployeeFilter] = useState('')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [modalOpen, setModalOpen] = useState(false)
  const [deleting, setDeleting] = useState<Block | null>(null)

  const { data: employees } = useEmployees()
  const { data: blocks, isLoading } = useBlocks({
    from: toIso(from) || undefined,
    to: toIso(to, true) || undefined,
    employeeId: employeeFilter || undefined,
  })
  const { create, remove } = useBlockMutations()
  const toast = useToast()

  const employeeName = (block: Block) =>
    block.employeeId
      ? (employees ?? []).find((employee) => employee.id === block.employeeId)?.name ??
        'Empleado'
      : 'Todo el negocio'

  const columns: Column<Block>[] = [
    { key: 'employee', header: 'Empleado', render: employeeName },
    { key: 'start', header: 'Inicio', render: (block) => formatIsoDateTime(block.startAt) },
    { key: 'end', header: 'Fin', render: (block) => formatIsoDateTime(block.endAt) },
    { key: 'reason', header: 'Motivo', render: (block) => block.reason },
    {
      key: 'actions',
      header: '',
      render: (block) => (
        <span className="flex justify-end">
          <Button size="sm" variant="danger" onClick={() => setDeleting(block)}>
            Eliminar
          </Button>
        </span>
      ),
    },
  ]

  const handleDelete = async () => {
    if (!deleting) return
    await remove.mutateAsync(deleting.id)
    toast.success('Bloqueo eliminado')
    setDeleting(null)
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Bloqueos</h1>
          <Link to="/settings" className="text-xs text-brand-600 hover:underline dark:text-brand-400">
            ← Volver a ajustes
          </Link>
        </div>
        <Button onClick={() => setModalOpen(true)}>Nuevo bloqueo</Button>
      </header>

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="Empleado"
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
          >
            <option value="">Todos</option>
            {(employees ?? []).map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </Select>
          <Input label="Desde" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="Hasta" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Card>

      <Card>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : !blocks || blocks.length === 0 ? (
          <EmptyState
            icon="🚫"
            title="Sin bloqueos"
            description="Crea bloqueos para vacaciones, almuerzos o mantenimientos."
            action={<Button onClick={() => setModalOpen(true)}>Nuevo bloqueo</Button>}
          />
        ) : (
          <Table columns={columns} rows={blocks} rowKey={(block) => block.id} />
        )}
      </Card>

      <CreateBlockModal
        open={modalOpen}
        employees={employees ?? []}
        loading={create.isPending}
        onClose={() => setModalOpen(false)}
        onSubmit={async (input) => {
          await create.mutateAsync(input)
          toast.success('Bloqueo creado')
          setModalOpen(false)
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Eliminar bloqueo"
        description="Este horario volverá a estar disponible para agendar."
        confirmLabel="Eliminar"
        loading={remove.isPending}
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}

function CreateBlockModal({
  open,
  employees,
  loading,
  onClose,
  onSubmit,
}: {
  open: boolean
  employees: { id: string; name: string }[]
  loading: boolean
  onClose: () => void
  onSubmit: (input: { employeeId?: string; startAt: string; endAt: string; reason: string }) => Promise<void>
}) {
  const [employeeId, setEmployeeId] = useState('')
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<Record<string, string>>({})

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const errors: Record<string, string> = {}
    if (!startAt) errors.startAt = 'Requerido'
    if (!endAt) errors.endAt = 'Requerido'
    if (startAt && endAt && new Date(startAt) >= new Date(endAt)) {
      errors.endAt = 'El fin debe ser posterior al inicio'
    }
    if (reason.trim().length < 3) errors.reason = 'Mínimo 3 caracteres'
    setError(errors)
    if (Object.keys(errors).length > 0) return
    await onSubmit({
      ...(employeeId ? { employeeId } : {}),
      startAt: new Date(startAt).toISOString(),
      endAt: new Date(endAt).toISOString(),
      reason: reason.trim(),
    })
    setEmployeeId('')
    setStartAt('')
    setEndAt('')
    setReason('')
    setError({})
  }

  return (
    <Modal open={open} onClose={onClose} title="Nuevo bloqueo">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Select
          label="Empleado (opcional)"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
        >
          <option value="">Todo el negocio</option>
          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
            </option>
          ))}
        </Select>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Inicio"
            type="datetime-local"
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            error={error.startAt}
          />
          <Input
            label="Fin"
            type="datetime-local"
            value={endAt}
            onChange={(e) => setEndAt(e.target.value)}
            error={error.endAt}
          />
        </div>
        <Textarea
          label="Motivo"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={error.reason}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={loading}>
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
