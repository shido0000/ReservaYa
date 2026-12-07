import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { api, ApiError } from '../../lib/api'
import { useAuth } from '../../hooks/useAuth'
import { useAuthStore, selectIsAuthenticated } from '../../stores/auth.store'
import type { LoginResponse } from '../../stores/auth.store'

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'La contraseña es obligatoria'),
})

export function LoginPage() {
  const navigate = useNavigate()
  const { setAuth } = useAuth()
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (isAuthenticated) return <Navigate to="/" replace />

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    const parsed = loginSchema.safeParse({ email, password })
    if (!parsed.success) {
      const errors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0])
        if (!errors[key]) errors[key] = issue.message
      }
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    setLoading(true)
    try {
      const response = await api.post<LoginResponse>('/api/v1/auth/login', parsed.data)
      setAuth(response.data)
      navigate('/', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.code === 'UNAUTHORIZED' ? 'Credenciales incorrectas' : error.message)
      } else {
        setFormError('No se pudo iniciar sesión')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-bold text-brand-600 dark:text-brand-400">
          ReservaYa
        </h1>
        <p className="mb-6 text-center text-sm text-slate-500 dark:text-slate-400">
          Inicia sesión para gestionar tu agenda
        </p>
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
          noValidate
        >
          <Input
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />
          <Input
            label="Contraseña"
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />
          {formError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {formError}
            </p>
          )}
          <Button type="submit" loading={loading} className="w-full">
            Entrar
          </Button>
          <p className="text-center text-sm text-slate-500 dark:text-slate-400">
            ¿No tienes cuenta?{' '}
            <Link to="/register" className="font-medium text-brand-600 dark:text-brand-400">
              Regístrate
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
