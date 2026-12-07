import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../lib/api', () => ({
  ApiError: class FakeApiError extends Error {},
  api: {
    post: vi.fn(),
    get: vi.fn(),
    defaults: { baseURL: 'http://localhost' },
  },
}))

import { api } from '../../lib/api'
import { useAuthStore } from '../../stores/auth.store'
import { RegisterPage } from '../auth/RegisterPage'

function fillStep1() {
  fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Ana Pérez' } })
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@demo.cu' } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'Secreta123' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
}

describe('RegisterPage', () => {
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

  it('valida la contraseña débil en el paso 1', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@demo.cu' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'corta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Mínimo 8 caracteres')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('completa los 2 pasos y registra', async () => {
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: {
        user: { id: 'u1', email: 'ana@demo.cu', phone: null, name: 'Ana', createdAt: '', updatedAt: '' },
        businesses: [
          { id: 'b1', name: 'Mi Negocio', slug: 'mi-negocio', plan: 'FREE', role: 'OWNER' },
        ],
        accessToken: 'access',
        refreshToken: 'refresh',
      },
    })
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )
    fillStep1()
    fireEvent.change(screen.getByLabelText('Nombre del negocio'), {
      target: { value: 'Mi Negocio' },
    })
    fireEvent.change(screen.getByLabelText(/Slug/), { target: { value: 'mi-negocio' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await waitFor(() => {
      expect(useAuthStore.getState().activeBusinessId).toBe('b1')
    })
    expect(api.post).toHaveBeenCalledWith('/api/v1/auth/register', {
      name: 'Ana Pérez',
      email: 'ana@demo.cu',
      phone: undefined,
      password: 'Secreta123',
      businessName: 'Mi Negocio',
      businessSlug: 'mi-negocio',
    })
  })
})
