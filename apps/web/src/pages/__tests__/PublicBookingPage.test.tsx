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
import { PublicBookingPage } from '../public/PublicBookingPage'

const businessData = {
  business: { name: 'Barbería Demo', slug: 'barberia-demo', currency: 'CUP', timezone: 'UTC' },
  services: [
    { id: 's1', name: 'Corte', durationMin: 30, priceCUP: 500, priceUSD: 2 },
    { id: 's2', name: 'Barba', durationMin: 20, priceCUP: 300, priceUSD: 1.5 },
  ],
  employees: [{ id: 'e1', name: 'Carlos', color: '#3B82F6' }],
}

const slots = {
  slots: [
    { startAt: '2026-07-15T10:00:00.000Z', available: true },
    { startAt: '2026-07-15T11:00:00.000Z', available: false }, // ocupado: NO se muestra
    { startAt: '2026-07-15T15:00:00.000Z', available: true },
  ],
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/r/barberia-demo']}>
        <Routes>
          <Route path="/r/:slug" element={<PublicBookingPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function mockHappyPath() {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes('/availability')) return { data: slots }
    return { data: businessData }
  })
}

beforeEach(() => {
  vi.mocked(api.get).mockReset()
  vi.mocked(api.post).mockReset()
  vi.mocked(api.patch).mockReset()
})

describe('PublicBookingPage', () => {
  it('flujo completo: servicio → empleado → slot → datos → POST /book → código', async () => {
    mockHappyPath()
    vi.mocked(api.post).mockResolvedValue({ data: { appointmentId: 'a1', code: 'ABC123' } })
    renderPage()

    // Paso 1: elegir servicio
    fireEvent.click(await screen.findByText('Corte'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))

    // Paso 2: cualquiera disponible (por defecto) → continuar
    await screen.findByText('2. Elige profesional')
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))

    // Paso 3: slots disponibles (11:00 ocupado no aparece)
    expect(await screen.findByText('10:00')).toBeTruthy()
    expect(screen.queryByText('11:00')).toBeNull()
    expect(screen.getByText('15:00')).toBeTruthy()
    fireEvent.click(screen.getByText('10:00'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))

    // Paso 4: datos del cliente
    await screen.findByText('4. Tus datos')
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Yanet Pérez' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '+53 51234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reserva' }))

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    expect(api.post).toHaveBeenCalledWith('/api/v1/public/barberia-demo/book', {
      clientName: 'Yanet Pérez',
      clientPhone: '+53 51234567',
      serviceId: 's1',
      startAt: '2026-07-15T10:00:00.000Z',
      honeypot: '',
    })

    // Pantalla de éxito con código de 6 caracteres
    expect(await screen.findByTestId('booking-code')).toHaveTextContent('ABC123')
    expect(screen.getByText('Consultar mi cita')).toBeTruthy()
    expect(screen.getByText(/Recordar por WhatsApp/)).toBeTruthy()
    expect(screen.getByText(/Añadir al calendario/)).toBeTruthy()
  })

  it('valida teléfono y nombre antes de llamar a la API', async () => {
    mockHappyPath()
    renderPage()

    fireEvent.click(await screen.findByText('Corte'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('2. Elige profesional')
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    fireEvent.click(await screen.findByText('10:00'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('4. Tus datos')

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'A' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '51234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reserva' }))

    expect(await screen.findByText(/formato \+53 5XXXXXXX/)).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('honeypot vacío no rompe el flujo (se envía honeypot: "")', async () => {
    mockHappyPath()
    vi.mocked(api.post).mockResolvedValue({ data: { appointmentId: 'a1', code: 'XYZ789' } })
    renderPage()

    fireEvent.click(await screen.findByText('Corte'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('2. Elige profesional')
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    fireEvent.click(await screen.findByText('10:00'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('4. Tus datos')
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Yanet Pérez' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '+53 51234567' } })
    // El honeypot (website) queda vacío, como lo deja un humano
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reserva' }))

    expect(await screen.findByTestId('booking-code')).toHaveTextContent('XYZ789')
  })

  it('honeypot lleno bloquea silenciosamente: NO llama a la API y muestra éxito genérico', async () => {
    mockHappyPath()
    renderPage()

    fireEvent.click(await screen.findByText('Corte'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('2. Elige profesional')
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    fireEvent.click(await screen.findByText('10:00'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('4. Tus datos')
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Bot Malo' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '+53 51234567' } })
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'https://spam.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reserva' }))

    expect(await screen.findByText('Reserva registrada')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
    expect(screen.queryByTestId('booking-code')).toBeNull()
  })

  it('SLOT_OCCUPIED: mensaje + refresca slots + mantiene selección previa', async () => {
    mockHappyPath()
    vi.mocked(api.post).mockRejectedValue(
      new (await import('../../lib/api')).ApiError('SLOT_OCCUPIED', 'Ocupado', 409),
    )
    renderPage()

    fireEvent.click(await screen.findByText('Corte'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('2. Elige profesional')
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    fireEvent.click(await screen.findByText('10:00'))
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
    await screen.findByText('4. Tus datos')
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Yanet Pérez' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '+53 51234567' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reserva' }))

    // Vuelve al paso 3 con el mensaje y refresca disponibilidad
    expect(await screen.findByRole('alert')).toHaveTextContent('acaba de ser reservado')
    expect(screen.getByText('3. Elige fecha y hora')).toBeTruthy()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3)) // negocio + availability inicial + refetch
    // La selección previa se mantiene (10:00 sigue marcado)
    expect(screen.getByText('10:00').getAttribute('aria-pressed')).toBe('true')
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('404 del negocio muestra mensaje claro', async () => {
    vi.mocked(api.get).mockRejectedValue(
      new (await import('../../lib/api')).ApiError('NOT_FOUND', 'No encontrado', 404),
    )
    renderPage()
    expect(
      await screen.findByText('Esta página de reservas no está disponible'),
    ).toBeTruthy()
  })
})
