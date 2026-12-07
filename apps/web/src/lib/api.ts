import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { useAuthStore } from '../stores/auth.store'

export class ApiError extends Error {
  readonly code: string
  readonly statusCode: number
  readonly details?: unknown

  constructor(code: string, message: string, statusCode: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  headers: { 'Content-Type': 'application/json' },
})

function extractError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (axios.isAxiosError(error)) {
    const statusCode = error.response?.status ?? 0
    const body = error.response?.data as
      | { error?: { code?: string; message?: string; details?: unknown } }
      | undefined
    if (body?.error) {
      return new ApiError(
        body.error.code ?? 'INTERNAL',
        body.error.message ?? error.message,
        statusCode,
        body.error.details,
      )
    }
    if (error.code === 'ECONNABORTED' || error.message === 'Network Error') {
      return new ApiError('NETWORK', 'Sin conexión con el servidor', statusCode)
    }
    return new ApiError('INTERNAL', error.message, statusCode)
  }
  return new ApiError('INTERNAL', 'Error inesperado', 500)
}

api.interceptors.request.use((config) => {
  const { accessToken } = useAuthStore.getState()
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

let refreshPromise: Promise<AuthTokens> | null = null

async function refreshTokens(): Promise<AuthTokens> {
  const { refreshToken } = useAuthStore.getState()
  if (!refreshToken) throw new ApiError('TOKEN_INVALID', 'Sesión expirada', 401)

  const response = await axios.post<AuthTokens>(
    `${api.defaults.baseURL}/api/v1/auth/refresh`,
    { refreshToken },
  )
  return response.data
}

async function tryRefresh(): Promise<AuthTokens | null> {
  try {
    if (!refreshPromise) {
      refreshPromise = refreshTokens().finally(() => {
        refreshPromise = null
      })
    }
    return await refreshPromise
  } catch {
    return null
  }
}

function forceLogout() {
  useAuthStore.getState().logout()
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.assign('/login')
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    const apiError = extractError(error)
    const original = error as AxiosError

    if (
      apiError.code === 'TOKEN_EXPIRED' &&
      original.config &&
      !(original.config as AxiosRequestConfig & { _retried?: boolean })._retried
    ) {
      const tokens = await tryRefresh()
      if (tokens) {
        useAuthStore.getState().setTokens(tokens.accessToken, tokens.refreshToken)
        const config = original.config as AxiosRequestConfig & { _retried?: boolean }
        config._retried = true
        config.headers = { ...config.headers, Authorization: `Bearer ${tokens.accessToken}` }
        return api.request(config)
      }
      forceLogout()
    }

    throw apiError
  },
)
