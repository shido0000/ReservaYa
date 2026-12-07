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
import { AppointmentModal } from '../agenda/AppointmentModal'

function mockGets() {
  ;(api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url.includes('/clients')) {
      return Promise.resolve({
        data: {
          items: [
            {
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
          ],
          total: 1,
          page: 1,
          pageSize: 10,
        },
      })
    }
    if (url.includes('/employees')) {
      return Promise.resolve({
        data: {
          items: [
            {
              id: 'e1',
              businessId: 'b1',
              name: 'Carlos',
              color: '#3B82F6',
              isActive: true,
              createdAt: '',
              updatedAt: '',
            },
          ],
        },
      })
    }
    if (url.includes('/services')) {
      return Promise.resolve({
        data: {
          items: [
            {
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
          ],
        },
      })
    }
    if (url.includes('/availability')) {
      return Promise.resolve({
        data: {
          date: '2026-07-15',
          employeeId: 'e1',
          serviceId: 's1',
          slots: [
            { startAt: '2026-07-15T09:00:00.000Z', available: true },
            { startAt: '2026-07-15T09:15:00.000Z', available: false },
          ],
        },
      })
    }
    return Promise.resolve({ data: { items: [] } })
  })
}

function renderModal(open = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AppointmentModal open={open} onClose={vi.fn()} />
    </QueryClientProvider>,
  )
}

describe('AppointmentModal', () => {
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

  it('valida campos requeridos sin llamar a la API', async () => {
    mockGets()
    renderModal()
    fireEvent.click(await screen.findByRole('button', { name: 'Crear cita' }))
    await waitFor(() => {
      expect(screen.getAllByText('Selecciona un cliente').length).toBeGreaterThanOrEqual(2)
      expect(screen.getAllByText('Selecciona un servicio').length).toBeGreaterThanOrEqual(2)
      expect(screen.getAllByText('Selecciona un empleado').length).toBeGreaterThanOrEqual(2)
      expect(screen.getByText('Selecciona un horario')).toBeInTheDocument()
    })
    expect(api.post).not.toHaveBeenCalled()
  })

  it('envía POST /appointments con los datos completos', async () => {
    mockGets()
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { id: 'a1' } })
    renderModal()
    await screen.findByText('Yanet Pérez — +5351234567')
    await screen.findByText('Corte (30 min)')
    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: 'c1' } })
    fireEvent.change(screen.getByLabelText('Servicio'), { target: { value: 's1' } })
    fireEvent.change(screen.getByLabelText('Empleado'), { target: { value: 'e1' } })
    await screen.findByText('09:00')
    fireEvent.click(screen.getByRole('button', { name: '09:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Crear cita' }))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/api/v1/appointments',
        expect.objectContaining({
          clientId: 'c1',
          employeeId: 'e1',
          serviceId: 's1',
          startAt: '2026-07-15T09:00:00.000Z',
        }),
      )
    })
  })

  it('muestra mensaje específico cuando el slot está ocupado', async () => {
    mockGets()
    const { ApiError } = await import('../../lib/api')
    ;(api.post as ReturnType<typeof vi.fn>).mockRejectedValue(
      new ApiError('SLOT_OCCUPIED', 'ocupado', 409),
    )
    renderModal()
    await screen.findByText('Yanet Pérez — +5351234567')
    await screen.findByText('Corte (30 min)')
    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: 'c1' } })
    fireEvent.change(screen.getByLabelText('Servicio'), { target: { value: 's1' } })
    fireEvent.change(screen.getByLabelText('Empleado'), { target: { value: 'e1' } })
    await screen.findByText('09:00')
    fireEvent.click(screen.getByRole('button', { name: '09:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Crear cita' }))
    expect(await screen.findByText('Ese horario ya está ocupado. Elige otro slot.')).toBeInTheDocument()
  })
})
