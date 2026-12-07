import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../../lib/api', () => {
  class FakeApiError extends Error {
    code: string
    statusCode: number
    constructor(code: string, message: string, statusCode: number) {
      super(message)
      this.code = code
      this.statusCode = statusCode
    }
  }
  return {
    ApiError: FakeApiError,
    api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: { baseURL: 'http://localhost' } },
  }
})

import { api } from '../../lib/api'
import { useAuthStore } from '../../stores/auth.store'
import { ConflictsPanel } from '../agenda/ConflictsPanel'
import type { AppointmentWithRefs } from '../../types/api'

const conflicted = {
  id: 'a1',
  businessId: 'b1',
  clientId: 'c1',
  employeeId: 'e1',
  serviceId: 's1',
  startAt: '2026-07-15T10:00:00.000Z',
  durationMin: 30,
  status: 'CONFLICTED' as const,
  notes: null,
  priceCUP: 500,
  priceUSD: 2,
  paymentMethod: null,
  paidCUP: null,
  code: null,
  clientMutationId: 'm1',
  createdAt: '',
  updatedAt: '',
  client: {
    id: 'c1',
    businessId: 'b1',
    name: 'Yanet Pérez',
    phone: '+5351234567',
    email: null,
    notes: null,
    tags: [],
    createdAt: '',
    updatedAt: '',
  },
  employee: {
    id: 'e1',
    businessId: 'b1',
    name: 'Carlos',
    color: '#3B82F6',
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
  service: {
    id: 's1',
    businessId: 'b1',
    name: 'Corte',
    durationMin: 30,
    priceCUP: 500,
    priceUSD: 2,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
} as unknown as AppointmentWithRefs

function renderPanel(onReschedule = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <ConflictsPanel items={[conflicted]} onReschedule={onReschedule} />
    </QueryClientProvider>,
  )
}

describe('ConflictsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      user: { id: 'u1', email: 'o@demo.cu', phone: null, name: 'Owner', createdAt: '', updatedAt: '' },
      businesses: [{ id: 'b1', name: 'Demo', slug: 'demo', plan: 'PRO', role: 'OWNER' }],
      activeBusinessId: 'b1',
      accessToken: 'access',
      refreshToken: 'refresh',
    })
  })

  it('muestra el banner con el contador de conflictos', () => {
    renderPanel()
    expect(screen.getByRole('alert')).toHaveTextContent('1')
    expect(screen.getByText('En conflicto')).toBeInTheDocument()
  })

  it('cancela la cita en conflicto vía PATCH', async () => {
    ;(api.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ data: {} })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar cita' }))
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/api/v1/appointments/a1/status', {
        status: 'CANCELLED',
        notes: undefined,
      })
    })
  })

  it('invoca onReschedule al pulsar Resolver', () => {
    const onReschedule = vi.fn()
    renderPanel(onReschedule)
    fireEvent.click(screen.getByRole('button', { name: 'Resolver' }))
    expect(onReschedule).toHaveBeenCalledWith(conflicted)
  })
})
