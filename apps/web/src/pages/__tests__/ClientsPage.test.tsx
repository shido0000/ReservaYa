import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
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
import { ClientsPage } from '../clients/ClientsPage'
import { ClientDetailPage } from '../clients/ClientDetailPage'

const client = {
  id: 'c1',
  businessId: 'b1',
  name: 'Yanet Pérez',
  phone: '+5351234567',
  email: null,
  notes: null,
  tags: ['vip'],
  createdAt: '',
  updatedAt: '',
}

function renderPage(node: ReactNode, initial = '/clients') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route path="/clients" element={node} />
          <Route path="/clients/:id" element={node} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ClientsPage', () => {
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

  it('renderiza la lista de clientes', async () => {
    ;(api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { items: [client], total: 1, page: 1, pageSize: 20 },
    })
    renderPage(<ClientsPage />)
    expect(await screen.findByText('Yanet Pérez')).toBeInTheDocument()
  })

  it('busca con debounce y envía q a la API', async () => {
    ;(api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { items: [], total: 0, page: 1, pageSize: 20 },
    })
    renderPage(<ClientsPage />)
    fireEvent.change(await screen.findByPlaceholderText('Buscar por nombre o teléfono…'), {
      target: { value: 'Yanet' },
    })
    await waitFor(
      () => {
        expect(api.get).toHaveBeenCalledWith(
          '/api/v1/clients',
          expect.objectContaining({ params: expect.objectContaining({ q: 'Yanet' }) }),
        )
      },
      { timeout: 1500 },
    )
  })

  it('la ficha muestra stats del cliente', async () => {
    ;(api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url.includes('/clients/c1')) {
        return Promise.resolve({
          data: {
            client,
            lastAppointments: [],
            stats: { totalAppointments: 12, completed: 9, noShows: 1, totalRevenueCUP: 6500 },
          },
        })
      }
      return Promise.resolve({ data: { items: [] } })
    })
    renderPage(<ClientDetailPage />, '/clients/c1')
    expect(await screen.findByText('Yanet Pérez')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('9')).toBeInTheDocument()
  })
})
