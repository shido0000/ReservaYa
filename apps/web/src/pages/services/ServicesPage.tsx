import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, type Column } from '../../components/ui/Table'
import { Tooltip } from '../../components/ui/Tooltip'
import { useServices, useServiceMutations, type ServiceInput } from '../../hooks/useServices'
import { useSubscription } from '../../hooks/useSubscription'
import { useToast } from '../../hooks/useToast'
import { formatDuration, formatMoney } from '../../lib/format'
import { ServiceModal } from './ServiceModal'
import type { Service } from '@reservaya/shared'

export function ServicesPage() {
  const { data: services, isLoading } = useServices()
  const { create, update, remove } = useServiceMutations()
  const { data: subscription } = useSubscription()
  const toast = useToast()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Service | null>(null)
  const [deleting, setDeleting] = useState<Service | null>(null)

  const limit = subscription?.limits.services ?? null
  const usage = subscription?.usage.services ?? services?.length ?? 0
  const atLimit = limit !== null && usage >= limit

  const handleSubmit = async (input: ServiceInput) => {
    if (editing) {
      await update.mutateAsync({ id: editing.id, ...input })
      toast.success('Servicio actualizado')
    } else {
      await create.mutateAsync(input)
      toast.success('Servicio creado')
    }
    setModalOpen(false)
    setEditing(null)
  }

  const columns: Column<Service>[] = [
    { key: 'name', header: 'Nombre', render: (service) => service.name },
    {
      key: 'duration',
      header: 'Duración',
      render: (service) => formatDuration(service.durationMin),
    },
    { key: 'priceCUP', header: 'Precio CUP', render: (service) => formatMoney(service.priceCUP, 'CUP') },
    { key: 'priceUSD', header: 'Precio USD', render: (service) => formatMoney(service.priceUSD, 'USD') },
    {
      key: 'active',
      header: 'Activo',
      render: (service) =>
        service.isActive ? <Badge tone="green">Activo</Badge> : <Badge tone="gray">Inactivo</Badge>,
    },
    {
      key: 'actions',
      header: '',
      render: (service) => (
        <span className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setEditing(service)
              setModalOpen(true)
            }}
          >
            Editar
          </Button>
          <Button size="sm" variant="danger" onClick={() => setDeleting(service)}>
            Eliminar
          </Button>
        </span>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Servicios</h1>
        <Tooltip label={atLimit ? 'Alcanzaste el límite de tu plan. Mejora a PRO para agregar más.' : ''}>
          <Button
            onClick={() => {
              setEditing(null)
              setModalOpen(true)
            }}
            disabled={atLimit}
          >
            Nuevo servicio
          </Button>
        </Tooltip>
      </header>

      <Card>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : !services || services.length === 0 ? (
          <EmptyState
            icon="🛠️"
            title="Sin servicios"
            description="Crea los servicios que ofreces para poder agendar citas."
            action={<Button onClick={() => setModalOpen(true)}>Nuevo servicio</Button>}
          />
        ) : (
          <Table columns={columns} rows={services} rowKey={(service) => service.id} />
        )}
      </Card>

      <ServiceModal
        open={modalOpen}
        service={editing}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSubmit}
        loading={create.isPending || update.isPending}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Eliminar ${deleting?.name ?? ''}`}
        description="Si tiene citas asociadas se desactivará en lugar de eliminarse."
        confirmLabel="Eliminar"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleting) return
          await remove.mutateAsync(deleting.id)
          toast.success('Servicio eliminado')
          setDeleting(null)
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}
