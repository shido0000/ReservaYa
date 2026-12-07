import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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
      post: vi.fn(),
      get: vi.fn(),
      defaults: { baseURL: 'http://localhost' },
    },
  }
})

import { api } from '../../lib/api'
import { useAuthStore } from '../../stores/auth.store'
import { LoginPage } from '../auth/LoginPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <LoginPage />
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      businesses: [],
      activeBusinessId: null,
      accessToken: null,
      refreshToken: null,
    })
    vi.clearAllMocks()
  })

  it('valida campos vacíos sin llamar a la API', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Email inválido')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('envía credenciales y guarda la sesión', async () => {
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: {
        user: { id: 'u1', email: 'a@b.cu', phone: null, name: 'Ana', createdAt: '', updatedAt: '' },
        businesses: [
          { id: 'b1', name: 'Demo', slug: 'demo', plan: 'FREE', role: 'OWNER' },
        ],
        accessToken: 'access',
        refreshToken: 'refresh',
      },
    })
    renderPage()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.cu' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'secret123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => {
      expect(useAuthStore.getState().accessToken).toBe('access')
    })
    expect(api.post).toHaveBeenCalledWith('/api/v1/auth/login', {
      email: 'a@b.cu',
      password: 'secret123',
    })
  })

  it('muestra error con credenciales incorrectas', async () => {
    const { ApiError } = (await import('../../lib/api')) as unknown as {
      ApiError: new (code: string, message: string, statusCode: number) => Error
    }
    ;(api.post as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new ApiError('UNAUTHORIZED', 'Credenciales incorrectas', 401),
    )
    renderPage()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.cu' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Credenciales incorrectas')).toBeInTheDocument()
    expect(useAuthStore.getState().accessToken).toBeNull()
  })
})
