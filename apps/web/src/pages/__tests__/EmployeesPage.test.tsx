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
import { EmployeesPage } from '../employees/EmployeesPage'

const employee = {
  id: 'e1',
  businessId: 'b1',
  name: 'Carlos',
  color: '#3B82F6',
  isActive: true,
  createdAt: '',
  updatedAt: '',
}

function mockGets({ usage = 1 }: { usage?: number } = {}) {
  ;(api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
    if (url.includes('/employees')) {
      return Promise.resolve({ data: { items: [employee], total: 1, page: 1, pageSize: 100 } })
    }
    if (url.includes('/subscriptions/me')) {
      return Promise.resolve({
        data: {
          plan: 'FREE',
          planExpiresAt: null,
          limits: { employees: 1, services: 3, appointmentsPerMonth: 30, clients: 30 },
          usage: { employees: usage, services: 0, appointmentsThisMonth: 0, clients: 0 },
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
      <MemoryRouter initialEntries={['/employees']}>
        <EmployeesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('EmployeesPage', () => {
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

  it('renderiza la lista de empleados', async () => {
    mockGets()
    renderPage()
    expect(await screen.findByText('Carlos')).toBeInTheDocument()
  })

  it('deshabilita "Nuevo empleado" al alcanzar el límite FREE', async () => {
    mockGets({ usage: 1 })
    renderPage()
    await screen.findByText('Carlos')
    expect(screen.getByRole('button', { name: 'Nuevo empleado' })).toBeDisabled()
  })

  it('crea un empleado vía POST', async () => {
    mockGets({ usage: 0 })
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: employee })
    renderPage()
    await screen.findByText('Carlos')
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo empleado' }))
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Ana' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/v1/employees', expect.objectContaining({ name: 'Ana' }))
    })
  })

  it('edita un empleado vía PATCH', async () => {
    mockGets()
    ;(api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: employee })
    renderPage()
    await screen.findByText('Carlos')
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    const nameInput = await screen.findByLabelText('Nombre')
    fireEvent.change(nameInput, { target: { value: 'Carlos Pérez' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/api/v1/employees/e1', expect.objectContaining({ name: 'Carlos Pérez' }))
    })
  })
})
