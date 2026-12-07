import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Card } from '../components/ui/Card'
import { Tabs } from '../components/ui/Tabs'
import { Input } from '../components/ui/Input'
import { Badge } from '../components/ui/Badge'
import { useAuth } from '../hooks/useAuth'
import { api } from '../lib/api'

const tabs = [
  { id: 'perfil', label: 'Perfil' },
  { id: 'negocio', label: 'Negocio' },
  { id: 'horarios', label: 'Horarios' },
  { id: 'bloqueos', label: 'Bloqueos' },
  { id: 'miembros', label: 'Miembros' },
  { id: 'plan', label: 'Plan' },
]

interface PublicTokenState {
  slug: string
  isActive: boolean
  businessName: string
}

function PublicBookingCard() {
  const { activeBusiness } = useAuth()
  const queryClient = useQueryClient()

  const tokenQuery = useQuery({
    queryKey: ['public-token', activeBusiness?.id],
    queryFn: async () => {
      const response = await api.get<PublicTokenState>('/api/v1/public-token')
      return response.data
    },
    enabled: Boolean(activeBusiness),
  })

  const toggleMutation = useMutation({
    mutationFn: async (isActive: boolean) => {
      const response = await api.patch<PublicTokenState>('/api/v1/public-token', { isActive })
      return response.data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['public-token'] })
    },
  })

  const token = tokenQuery.data
  const publicUrl = token ? `${window.location.origin}/r/${token.slug}` : ''

  return (
    <Card title="Página pública">
      {tokenQuery.isLoading && (
        <p className="text-sm text-slate-500">Cargando configuración…</p>
      )}
      {tokenQuery.isError && (
        <p role="alert" className="text-sm text-red-600">
          No se pudo cargar la configuración de la página pública.
        </p>
      )}
      {token && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tus clientes pueden reservar sin llamar desde este enlace:
          </p>
          <Link
            to={`/r/${token.slug}`}
            className="block break-all font-mono text-sm text-brand-700 hover:underline dark:text-brand-300"
          >
            {publicUrl}
          </Link>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={token.isActive}
              disabled={toggleMutation.isPending}
              onChange={(e) => toggleMutation.mutate(e.target.checked)}
              className="h-5 w-5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
            />
            <span className="text-sm font-medium">
              Reservas en línea activadas
            </span>
          </label>
          {!token.isActive && (
            <p className="text-sm text-amber-700">
              La página pública está desactivada: los visitantes verán que no
              está disponible.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Link
              to="/qr"
              className="rounded-md bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-900/40 dark:text-brand-300"
            >
              Ver código QR →
            </Link>
          </div>
        </div>
      )}
    </Card>
  )
}

export function SettingsPage() {
  const { user, activeBusiness } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState('perfil')

  const handleTab = (id: string) => {
    if (id === 'horarios') {
      navigate('/settings/schedules')
      return
    }
    if (id === 'bloqueos') {
      navigate('/settings/blocks')
      return
    }
    setTab(id)
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Ajustes</h1>
      <Tabs tabs={tabs} active={tab} onChange={handleTab} />
      {tab === 'perfil' && (
        <Card title="Perfil">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Nombre" value={user?.name ?? ''} disabled />
            <Input label="Email" value={user?.email ?? ''} disabled />
          </div>
        </Card>
      )}
      {tab === 'negocio' && activeBusiness && (
        <Card title="Negocio">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Nombre" value={activeBusiness.name} disabled />
            <Input label="Slug" value={activeBusiness.slug} disabled />
          </div>
        </Card>
      )}
      {tab === 'negocio' && activeBusiness && <PublicBookingCard />}
      {tab === 'miembros' && (
        <Card title="Miembros">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            La invitación de miembros llegará en una fase posterior. Solo el OWNER puede invitar.
          </p>
        </Card>
      )}
      {tab === 'negocio' && (
        <Card title="Horarios y bloqueos">
          <div className="flex flex-wrap gap-3">
            <Link
              to="/settings/schedules"
              className="rounded-md bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-900/40 dark:text-brand-300"
            >
              Configurar horarios →
            </Link>
            <Link
              to="/settings/blocks"
              className="rounded-md bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-900/40 dark:text-brand-300"
            >
              Gestionar bloqueos →
            </Link>
            <Link
              to="/onboarding?force=1"
              className="rounded-md bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-900/40 dark:text-brand-300"
            >
              Repetir onboarding →
    </Link>
          </div>
        </Card>
      )}
      {tab === 'plan' && activeBusiness && (
        <Card title="Plan actual">
          <Badge tone="blue">{activeBusiness.plan}</Badge>
        </Card>
      )}
    </div>
  )
}
