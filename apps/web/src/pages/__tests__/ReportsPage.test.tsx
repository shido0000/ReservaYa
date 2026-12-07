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
import { ReportsPage } from '../reports/ReportsPage'

function makeAppointment(overrides: Record<string, unknown>) {
  return {
    id: 'a1',
    businessId: 'b1',
    clientId: 'c1',
    employeeId: 'e1',
    serviceId: 's1',
    startAt: '2026-07-15T10:00:00.000Z',
    durationMin: 30,
    status: 'ATTENDED',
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
    ...overrides,
  }
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ReportsPage', () => {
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

  it('renderiza las tarjetas de stats a partir de las citas', async () => {
    const today = new Date().toISOString().slice(0, 10)
    ;(api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url.includes('/appointments.csv')) {
        return Promise.resolve({ data: new Blob(['csv']) })
      }
      return Promise.resolve({
        data: {
          items: [
            makeAppointment({ id: 'a1', startAt: `${today}T10:00:00.000Z`, paidCUP: 500 }),
            makeAppointment({ id: 'a2', startAt: `${today}T11:00:00.000Z`, paidCUP: 700 }),
            makeAppointment({ id: 'a3', startAt: `${today}T12:00:00.000Z`, status: 'NO_SHOW' }),
          ],
          total: 3,
          page: 1,
          pageSize: 500,
        },
      })
    })
    renderPage()
    expect(await screen.findByText('Citas totales')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('Atendidas').closest('div')).toHaveTextContent('2')
      expect(screen.getByText('No asistieron').closest('div')).toHaveTextContent('1')
    })
    expect(screen.getByTestId('bar-chart')).toBeInTheDocument()
    await screen.findByText('Carlos')
  })

  it('exporta CSV llamando al endpoint de reportes', async () => {
    const createObjectURL = vi.fn(() => 'blob:x')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    ;(api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url.includes('/appointments.csv')) {
        return Promise.resolve({ data: new Blob(['csv']) })
      }
      return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 500 } })
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar CSV' }))
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        '/api/v1/reports/appointments.csv',
        expect.objectContaining({ responseType: 'blob' }),
      )
    })
    expect(createObjectURL).toHaveBeenCalled()
  })
})
