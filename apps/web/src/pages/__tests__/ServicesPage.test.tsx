import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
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
import { ServicesPage } from '../services/ServicesPage'

const service = {
  id: 's1',
  businessId: 'b1',
  name: 'Corte',
  durationMin: 30,
  priceCUP: 500,
  priceUSD: 2,
  isActive: true,
  createdAt: '',
  updatedAt: '',
}

function mockGets({ usage = 0 }: { usage?: number } = {}) {
  ;(api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url.includes('/services')) {
      return Promise.resolve({ data: { items: [service], total: 1, page: 1, pageSize: 100 } })
    }
    if (url.includes('/subscriptions/me')) {
      return Promise.resolve({
        data: {
          plan: 'FREE',
          planExpiresAt: null,
          limits: { employees: 1, services: 3, appointmentsPerMonth: 30, clients: 30 },
          usage: { employees: 1, services: usage, appointmentsThisMonth: 0, clients: 0 },
        },
      })
    }
    return Promise.resolve({ data: { items: [] } })
  })
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/services']}>
        <ServicesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ServicesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      user: { id: 'u1', email: 'o@demo.cu', phone: null, name: 'Owner', createdAt: '', updatedAt: '' },
      businesses: [{ id: 'b1', name: 'Demo', slug: 'demo', plan: 'FREE', role: 'OWNER' }],
      activeBusinessId: 'b1',
      accessToken: 'access',
      refreshToken: 'refresh',
    })
  })

  it('renderiza la lista de servicios', async () => {
    mockGets()
    renderPage()
    expect(await screen.findByText('Corte')).toBeInTheDocument()
    expect(screen.getByText('30 min')).toBeInTheDocument()
  })

  it('deshabilita "Nuevo servicio" al alcanzar el límite FREE=3', async () => {
    mockGets({ usage: 3 })
    renderPage()
    await screen.findByText('Corte')
    expect(screen.getByRole('button', { name: 'Nuevo servicio' })).toBeDisabled()
  })

  it('crea un servicio vía POST', async () => {
    mockGets()
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: service })
    renderPage()
    await screen.findByText('Corte')
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo servicio' }))
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Barba' } })
    fireEvent.change(screen.getByLabelText('Duración (minutos)'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/api/v1/services',
        expect.objectContaining({ name: 'Barba', durationMin: 20 }),
      )
    })
  })
})
