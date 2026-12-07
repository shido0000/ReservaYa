import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Pagination } from '../../components/ui/Pagination'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, type Column } from '../../components/ui/Table'
import { useClients } from '../../hooks/useClients'
import { useDebounce } from '../../hooks/useDebounce'
import { formatPhone } from '../../lib/format'
import { ClientModal } from './ClientModal'
import type { Client } from '@reservaya/shared'

export function ClientsPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const debouncedSearch = useDebounce(search, 300)
  const { data, isLoading } = useClients({ q: debouncedSearch || undefined, page, pageSize: 20 })

  const columns: Column<Client>[] = [
    {
      key: 'name',
      header: 'Nombre',
      render: (client) => (
        <Link
          to={`/clients/${client.id}`}
          className="font-medium text-brand-600 hover:underline dark:text-brand-400"
        >
          {client.name}
        </Link>
      ),
    },
    { key: 'phone', header: 'Teléfono', render: (client) => formatPhone(client.phone) },
    { key: 'email', header: 'Email', render: (client) => client.email ?? '—' },
    {
      key: 'tags',
      header: 'Etiquetas',
      render: (client) => (
        <span className="flex flex-wrap gap-1">
          {client.tags.map((tag) => (
            <Badge key={tag} tone="blue">
              {tag}
            </Badge>
          ))}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (client) => (
        <span className="flex justify-end">
          <Link to={`/clients/${client.id}`}>
            <Button size="sm" variant="secondary">
              Ver ficha
            </Button>
          </Link>
        </span>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Clientes</h1>
        <Button onClick={() => setModalOpen(true)}>Nuevo cliente</Button>
      </header>

      <Card>
        <div className="mb-4">
          <Input
            type="search"
            placeholder="Buscar por nombre o teléfono…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
        </div>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon="👥"
            title={debouncedSearch ? 'Sin resultados' : 'Sin clientes'}
            description={
              debouncedSearch
                ? 'Ningún cliente coincide con la búsqueda.'
                : 'Los clientes aparecerán aquí, también se crean al agendar una cita.'
            }
          />
        ) : (
          <>
            <Table columns={columns} rows={data.items} rowKey={(client) => client.id} />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onChange={setPage}
            />
          </>
        )}
      </Card>

      <ClientModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  )
}
