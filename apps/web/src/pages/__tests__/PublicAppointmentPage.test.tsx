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
    api: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      defaults: { baseURL: 'http://localhost' },
    },
  }
})

import { api } from '../../lib/api'
import { PublicAppointmentPage } from '../public/PublicAppointmentPage'

// Cita futura (dentro de ~10 días) para que sea mutable
const futureIso = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString()

const appointment = {
  code: 'ABC123',
  status: 'PENDING',
  startAt: futureIso,
  durationMin: 30,
  serviceId: 's1',
  employeeId: 'e1',
  service: { name: 'Corte' },
  employee: { name: 'Carlos' },
  clientName: 'Yanet Pérez',
  clientPhoneMasked: '+535*****67',
}

const rescheduleSlots = {
  slots: [
    { startAt: futureIso.replace(/T\d\d:.+/, 'T11:00:00.000Z'), available: true },
    { startAt: futureIso.replace(/T\d\d:.+/, 'T16:00:00.000Z'), available: true },
  ],
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/r/barberia-demo/appointment/ABC123']}>
          <Routes>
            <Route path="/r/:slug/appointment/:code" element={<>{children}</>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(<PublicAppointmentPage />, { wrapper: Wrapper })
}

function mockAppointment(overrides: Partial<typeof appointment> = {}) {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes('/availability')) return { data: rescheduleSlots }
    return { data: { ...appointment, ...overrides } }
  })
}

beforeEach(() => {
  vi.mocked(api.get).mockReset()
  vi.mocked(api.post).mockReset()
  vi.mocked(api.patch).mockReset()
})

describe('PublicAppointmentPage', () => {
  it('consulta: muestra nombre, servicio, empleado, fecha, hora, estado y código', async () => {
    mockAppointment()
    renderPage()

    expect(await screen.findByText('Yanet Pérez')).toBeTruthy()
    expect(screen.getByText('Corte')).toBeTruthy()
    expect(screen.getByText('Carlos')).toBeTruthy()
    expect(screen.getByText('ABC123')).toBeTruthy()
    expect(screen.getByText('Pendiente')).toBeTruthy()
    // Botones de acción visibles para cita PENDING futura
    expect(screen.getByText(/Reprogramar/)).toBeTruthy()
    expect(screen.getByText('Cancelar cita')).toBeTruthy()
  })

  it('reprogramar: requiere slot, POSTea reschedule con startAt y employeeId', async () => {
    mockAppointment()
    vi.mocked(api.post).mockImplementation(async (url: string) => {
      expect(url).toBe('/api/v1/public/barberia-demo/appointment/ABC123/reschedule')
      return { data: {} }
    })
    renderPage()

    fireEvent.click(await screen.findByText(/Reprogramar/))
    await screen.findByText('Elige nueva fecha y hora')

    // El botón de confirmar está deshabilitado sin slot (validación)
    const confirmButton = screen.getByRole('button', { name: 'Confirmar nueva hora' })
    expect(confirmButton.hasAttribute('disabled')).toBe(true)

    fireEvent.click(await screen.findByText('11:00'))
    expect(confirmButton.hasAttribute('disabled')).toBe(false)
    fireEvent.click(confirmButton)

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    expect(api.post).toHaveBeenCalledWith('/api/v1/public/barberia-demo/appointment/ABC123/reschedule', {
      startAt: rescheduleSlots.slots[0].startAt,
      employeeId: 'e1',
    })
    expect(await screen.findByRole('status')).toHaveTextContent('reprogramada')
  })

  it('cancelar: pide confirmación y luego POSTea cancel', async () => {
    mockAppointment()
    vi.mocked(api.post).mockImplementation(async (url: string) => {
      expect(url).toBe('/api/v1/public/barberia-demo/appointment/ABC123/cancel')
      return { data: {} }
    })
    renderPage()

    fireEvent.click(await screen.findByText('Cancelar cita'))
    // Confirmación inline
    expect(screen.getByText(/Esta acción no se puede deshacer/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar' }))

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('status')).toHaveTextContent('cancelada')
  })

  it('cita cancelada: no muestra botones de reprogramar/cancelar', async () => {
    mockAppointment({ status: 'CANCELLED' })
    renderPage()

    expect(await screen.findByText('Cancelada')).toBeTruthy()
    expect(screen.queryByText(/Reprogramar/)).toBeNull()
    expect(screen.queryByText('Cancelar cita')).toBeNull()
    expect(screen.getByText(/Esta cita está cancelada/)).toBeTruthy()
  })

  it('cita pasada o atendida: no se puede modificar', async () => {
    mockAppointment({ status: 'ATTENDED' })
    renderPage()

    expect(await screen.findByText('Atendida')).toBeTruthy()
    expect(screen.queryByText(/Reprogramar/)).toBeNull()
    expect(screen.getByText(/ya no se puede modificar/)).toBeTruthy()
  })

  it('404 muestra mensaje de cita no encontrada', async () => {
    vi.mocked(api.get).mockRejectedValue(
      new (await import('../../lib/api')).ApiError('NOT_FOUND', 'No encontrada', 404),
    )
    renderPage()
    expect(await screen.findByText('No encontramos tu cita')).toBeTruthy()
  })
})
