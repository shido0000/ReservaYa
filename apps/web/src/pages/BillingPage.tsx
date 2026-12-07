import { useState, type FormEvent } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Badge } from '../components/ui/Badge'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'

interface SubscriptionState {
  plan: 'FREE' | 'PRO' | 'ENTERPRISE'
  planExpiresAt: string | null
  limits: Record<string, number | null>
  usage: Record<string, number>
}

const USAGE_LABELS: [string, string][] = [
  ['employees', 'Empleados'],
  ['services', 'Servicios'],
  ['clients', 'Clientes'],
  ['appointmentsThisMonth', 'Citas este mes'],
]

export function BillingPage() {
  const { activeBusiness } = useAuth()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)

  const stateQuery = useQuery<SubscriptionState>({
    queryKey: ['subscription'],
    queryFn: async () => {
      const response = await api.get<SubscriptionState>('/api/v1/subscriptions/me')
      return response.data
    },
  })

  const activateMutation = useMutation({
    mutationFn: async (value: string) => {
      const response = await api.post<{ plan: string; planExpiresAt: string }>(
        '/api/v1/subscriptions/activate',
        { code: value },
      )
      return response.data
    },
    onSuccess: (data) => {
      toast.success(`Plan activado: ${data.plan}`)
      setCode('')
      void stateQuery.refetch()
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setCodeError(error.code === 'NOT_FOUND' ? 'Código no válido o ya usado' : error.message)
      }
    },
  })

  const handleActivate = (event: FormEvent) => {
    event.preventDefault()
    setCodeError(null)
    if (code.trim().length < 4) {
      setCodeError('Introduce un código válido')
      return
    }
    activateMutation.mutate(code.trim().toUpperCase())
  }

  const state = stateQuery.data

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Facturación</h1>
      <Card title="Plan actual">
        <div className="flex items-center gap-3">
          <Badge tone={state?.plan === 'FREE' ? 'gray' : 'blue'}>
            {state?.plan ?? activeBusiness?.plan ?? '—'}
          </Badge>
          {state?.planExpiresAt && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Vence: {new Date(state.planExpiresAt).toLocaleDateString('es')}
            </span>
          )}
        </div>
      </Card>
      <Card title="Uso del plan">
        <div className="space-y-4">
          {USAGE_LABELS.map(([key, label]) => {
            const used = state?.usage?.[key] ?? 0
            const limit = state?.limits?.[
              key === 'appointmentsThisMonth' ? 'appointmentsPerMonth' : key
            ]
            const percent = limit ? Math.min(100, (used / limit) * 100) : 0
            return (
              <div key={key}>
                <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{label}</span>
                  <span>
                    {used} / {limit ?? '∞'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-2 rounded-full bg-brand-600"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </Card>
      <Card title="Activar código">
        <form onSubmit={handleActivate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Input
            label="Código de activación"
            placeholder="PRO-XXXX-2026"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={codeError ?? undefined}
            className="uppercase"
          />
          <Button type="submit" loading={activateMutation.isPending}>
            Activar
          </Button>
        </form>
      </Card>
    </div>
  )
}
