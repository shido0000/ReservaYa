import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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
import { useAuthStore } from '../../stores/auth.store'
import { QRPage } from '../public/QRPage'

beforeEach(() => {
  vi.mocked(api.get).mockReset()
  vi.mocked(api.post).mockReset()
  useAuthStore.setState({
    user: null,
    businesses: [
      { id: 'b1', name: 'Barbería Demo', slug: 'barberia-demo', plan: 'PRO', role: 'OWNER' },
    ],
    activeBusinessId: 'b1',
    accessToken: 'token',
    refreshToken: 'refresh',
  })
  // jsdom no implementa createObjectURL
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:mock-qr'),
    writable: true,
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    writable: true,
  })
})

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <QRPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('QRPage', () => {
  it('renderiza el QR con el slug del negocio activo', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: new Blob(['png']) })
    renderPage()

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/v1/qr', {
      params: { slug: 'barberia-demo' },
      responseType: 'blob',
    }))

    expect(await screen.findByTestId('qr-image')).toBeTruthy()
    // El slug aparece en el enlace visible y en la línea "reservaya.app/r/..."
    expect(screen.getAllByText(/barberia-demo/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Imprime este QR y pégalo en tu local/)).toBeTruthy()
    expect(screen.getByText('⬇️ Descargar PNG')).toBeTruthy()
    expect(screen.getByText(/Copiar enlace público/)).toBeTruthy()
    // El enlace de descarga apunta al objectURL con nombre de archivo
    const downloadLink = screen.getByText('⬇️ Descargar PNG').closest('a')
    expect(downloadLink?.getAttribute('href')).toBe('blob:mock-qr')
    expect(downloadLink?.getAttribute('download')).toBe('qr-barberia-demo.png')
  })

  it('muestra error si la API falla', async () => {
    vi.mocked(api.get).mockRejectedValue(
      new (await import('../../lib/api')).ApiError('INTERNAL', 'Error', 500),
    )
    renderPage()
    expect(await screen.findByText('No se pudo generar el QR. Intenta de nuevo.')).toBeTruthy()
  })
})
