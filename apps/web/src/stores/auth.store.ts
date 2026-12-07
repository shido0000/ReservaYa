import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Plan, Role, User } from '@reservaya/shared'
import { api, type AuthTokens } from '../lib/api'

export interface BusinessSummary {
  id: string
  name: string
  slug: string
  plan: Plan
  role: Role
  planExpiresAt?: string | null
  /** null = aún no completó el onboarding; undefined = dato viejo en caché (se ignora). */
  onboardedAt?: string | null
}

export interface LoginResponse {
  user: User
  businesses: BusinessSummary[]
  accessToken: string
  refreshToken: string
}

interface AuthState {
  user: User | null
  businesses: BusinessSummary[]
  activeBusinessId: string | null
  accessToken: string | null
  refreshToken: string | null
  setTokens: (accessToken: string, refreshToken: string) => void
  setActiveBusiness: (businessId: string) => void
  setAuth: (data: LoginResponse) => void
  switchBusiness: (businessId: string) => Promise<void>
  logout: () => Promise<void>
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      businesses: [],
      activeBusinessId: null,
      accessToken: null,
      refreshToken: null,

      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),

      setActiveBusiness: (businessId) => set({ activeBusinessId: businessId }),

      setAuth: (data) =>
        set({
          user: data.user,
          businesses: data.businesses,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          activeBusinessId: data.businesses[0]?.id ?? null,
        }),

      switchBusiness: async (businessId) => {
        const current = get().activeBusinessId
        set({ activeBusinessId: businessId })
        try {
          const response = await api.post<{ accessToken: string; refreshToken: string }>(
            '/api/v1/auth/switch-business',
            { businessId },
          )
          get().setTokens(response.data.accessToken, response.data.refreshToken)
        } catch {
          set({ activeBusinessId: current })
          throw new Error('No se pudo cambiar de negocio')
        }
      },

      logout: async () => {
        const { refreshToken } = get()
        try {
          if (refreshToken) {
            await api.post('/api/v1/auth/logout', { refreshToken })
          }
        } catch {
          void 0
        }
        set({
          user: null,
          businesses: [],
          activeBusinessId: null,
          accessToken: null,
          refreshToken: null,
        })
      },
    }),
    {
      name: 'reservaya-auth',
      partialize: (state) => ({
        user: state.user,
        businesses: state.businesses,
        activeBusinessId: state.activeBusinessId,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
    },
  ),
)

export function selectActiveBusiness(state: AuthState): BusinessSummary | null {
  return (
    state.businesses.find((business) => business.id === state.activeBusinessId) ??
    state.businesses[0] ??
    null
  )
}

export function selectIsAuthenticated(state: AuthState): boolean {
  return Boolean(state.accessToken && state.user)
}

export function authHeader(tokens: AuthTokens): Record<string, string> {
  return { Authorization: `Bearer ${tokens.accessToken}` }
}
