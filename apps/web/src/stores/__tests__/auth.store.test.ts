import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/api', () => {
  class FakeApiError extends Error {}
  return {
    ApiError: FakeApiError,
    api: {
      post: vi.fn(async (url: string) => {
        if (url === '/api/v1/auth/logout') return { data: {} }
        throw new Error('unexpected')
      }),
      defaults: { baseURL: 'http://localhost' },
      create: vi.fn(),
    },
  }
})

import { api } from '../../lib/api'
import { useAuthStore } from '../auth.store'
import type { LoginResponse } from '../auth.store'

const loginResponse: LoginResponse = {
  user: { id: 'u1', email: 'a@b.cu', phone: null, name: 'Ana', createdAt: '', updatedAt: '' },
  businesses: [
    { id: 'b1', name: 'Barbería Demo', slug: 'barberia-demo', plan: 'PRO', role: 'OWNER' },
  ],
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
}

describe('auth.store', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      businesses: [],
      activeBusinessId: null,
      accessToken: null,
      refreshToken: null,
    })
  })

  it('setAuth guarda sesión y negocio activo', () => {
    useAuthStore.getState().setAuth(loginResponse)
    const state = useAuthStore.getState()
    expect(state.user?.id).toBe('u1')
    expect(state.activeBusinessId).toBe('b1')
    expect(state.accessToken).toBe('access-1')
  })

  it('logout limpia el estado y llama al endpoint', async () => {
    useAuthStore.getState().setAuth(loginResponse)
    await useAuthStore.getState().logout()
    const state = useAuthStore.getState()
    expect(state.accessToken).toBeNull()
    expect(state.user).toBeNull()
    expect(api.post).toHaveBeenCalledWith('/api/v1/auth/logout', { refreshToken: 'refresh-1' })
  })

  it('switchBusiness actualiza tokens del endpoint', async () => {
    useAuthStore.getState().setAuth(loginResponse)
    ;(api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { accessToken: 'access-2', refreshToken: 'refresh-2' },
    })
    await useAuthStore.getState().switchBusiness('b1')
    expect(useAuthStore.getState().accessToken).toBe('access-2')
  })
})
