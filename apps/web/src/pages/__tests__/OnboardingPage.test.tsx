import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../../lib/api', () => ({
  ApiError: class FakeApiError extends Error {
    code: string
    statusCode: number
    constructor(code: string, message: string, statusCode: number) {
      super(message)
      this.code = code
      this.statusCode = statusCode
    }
  },
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: { baseURL: 'http://localhost' } },
}))

import { api } from '../../lib/api'
import { useAuthStore } from '../../stores/auth.store'
import { OnboardingPage } from '../onboarding/OnboardingPage'

const business = {
  id: 'b1',
  name: 'Barbería Nueva',
  slug: 'barberia-nueva',
  plan: 'FREE' as const,
  role: 'OWNER' as const,
  onboardedAt: null,
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { networkMode: 'always' } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('OnboardingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      user: { id: 'u1', name: 'Owner', email: 'o@x.cu' } as never,
      businesses: [business],
      activeBusinessId: 'b1',
      accessToken: 'tok',
      refreshToken: 'rtok',
    })
    ;(api.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { items: [] } })
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: {} })
    ;(api.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { onboardedAt: new Date().toISOString() } })
  })

  it('muestra el paso 1 de bienvenida con la opción de saltar', () => {
    renderPage()
    expect(screen.getByText(/Bienvenido a ReservaYa/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Saltar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeInTheDocument()
  })

  it('saltar marca el negocio como onboarded (PATCH /business/onboarded)', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Saltar' }))
    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/api/v1/business/onboarded')
    })
  })

  it('no redirige con ?force=1 aunque el negocio ya esté onboarded', () => {
    useAuthStore.setState({
      businesses: [{ ...business, onboardedAt: new Date().toISOString() }],
    })
    // jsdom: simulamos force en la URL
    Object.defineProperty(window, 'location', {
      writable: true,
      value: { ...window.location, search: '?force=1' },
    })
    renderPage()
    expect(screen.getByText(/Bienvenido a ReservaYa/)).toBeInTheDocument()
  })

  it('paso 3 permite crear un empleado "Yo" (trabajo solo)', async () => {
    renderPage()
    // Paso 1 → Continuar (paso horario)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    // Paso 2 (horarios) → Continuar guarda schedules
    await waitFor(() => expect(screen.getByText(/Configura tu horario/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(api.post).toHaveBeenCalled())
    // Paso 3: empleado
    expect(await screen.findByText(/Añade tu primer empleado/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/Trabajo solo/))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => {
      const createCall = (api.post as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => String(c[0]).includes('/employees'),
      )
      expect(createCall).toBeTruthy()
      expect(createCall![1].name).toBe('Yo')
    })
  })
})
