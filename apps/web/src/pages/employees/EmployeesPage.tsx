import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, type Column } from '../../components/ui/Table'
import { Tooltip } from '../../components/ui/Tooltip'
import { useEmployees, useEmployeeMutations, type EmployeeInput } from '../../hooks/useEmployees'
import { useSubscription } from '../../hooks/useSubscription'
import { useToast } from '../../hooks/useToast'
import { EmployeeModal } from './EmployeeModal'
import type { Employee } from '@reservaya/shared'

export function EmployeesPage() {
  const { data: employees, isLoading } = useEmployees()
  const { create, update, remove } = useEmployeeMutations()
  const { data: subscription } = useSubscription()
  const toast = useToast()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Employee | null>(null)
  const [deleting, setDeleting] = useState<Employee | null>(null)

  const limit = subscription?.limits.employees ?? null
  const usage = subscription?.usage.employees ?? employees?.length ?? 0
  const atLimit = limit !== null && usage >= limit

  const handleSubmit = async (input: EmployeeInput) => {
    if (editing) {
      await update.mutateAsync({ id: editing.id, ...input })
      toast.success('Empleado actualizado')
    } else {
      await create.mutateAsync(input)
      toast.success('Empleado creado')
    }
    setModalOpen(false)
    setEditing(null)
  }

  const handleDelete = async () => {
    if (!deleting) return
    await remove.mutateAsync(deleting.id)
    toast.success('Empleado eliminado')
    setDeleting(null)
  }

  const columns: Column<Employee>[] = [
    {
      key: 'name',
      header: 'Nombre',
      render: (employee) => (
        <span className="flex items-center gap-2">
          <span
            className="inline-block h-3 w-3 rounded-full"
            style={{ backgroundColor: employee.color }}
            aria-hidden="true"
          />
          {employee.name}
        </span>
      ),
    },
    {
      key: 'active',
      header: 'Activo',
      render: (employee) =>
        employee.isActive ? <Badge tone="green">Activo</Badge> : <Badge tone="gray">Inactivo</Badge>,
    },
    {
      key: 'actions',
      header: '',
      render: (employee) => (
        <span className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setEditing(employee)
              setModalOpen(true)
            }}
          >
            Editar
          </Button>
          <Button size="sm" variant="danger" onClick={() => setDeleting(employee)}>
            Eliminar
          </Button>
        </span>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Empleados</h1>
        <Tooltip label={atLimit ? 'Alcanzaste el límite de tu plan. Mejora a PRO para agregar más.' : ''}>
          <Button
            onClick={() => {
              setEditing(null)
              setModalOpen(true)
            }}
            disabled={atLimit}
          >
            Nuevo empleado
          </Button>
        </Tooltip>
      </header>

      <Card>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : !employees || employees.length === 0 ? (
          <EmptyState
            icon="✂️"
            title="Sin empleados"
            description="Agrega tu primer empleado para empezar a agendar citas."
            action={<Button onClick={() => setModalOpen(true)}>Nuevo empleado</Button>}
          />
        ) : (
          <Table columns={columns} rows={employees} rowKey={(employee) => employee.id} />
        )}
      </Card>

      <EmployeeModal
        open={modalOpen}
        employee={editing}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSubmit}
        loading={create.isPending || update.isPending}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Eliminar a ${deleting?.name ?? ''}`}
        description={
          deleting?.isActive
            ? 'Si tiene citas futuras se desactivará en lugar de eliminarse. Considera desactivarlo para conservar el historial.'
            : 'Esta acción no se puede deshacer.'
        }
        confirmLabel="Eliminar"
        loading={remove.isPending}
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}
