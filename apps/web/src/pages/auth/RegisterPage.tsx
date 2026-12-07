import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { api, ApiError } from '../../lib/api'
import { useAuth } from '../../hooks/useAuth'
import { useAuthStore, selectIsAuthenticated } from '../../stores/auth.store'
import type { LoginResponse } from '../../stores/auth.store'

const passwordSchema = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .regex(/[a-zA-Z]/, 'Debe incluir al menos una letra')
  .regex(/\d/, 'Debe incluir al menos un número')

const registerSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres'),
  email: z.string().email('Email inválido'),
  phone: z.string().min(6, 'Teléfono inválido').optional().or(z.literal('')),
  password: passwordSchema,
  businessName: z.string().min(2, 'Mínimo 2 caracteres'),
  businessSlug: z
    .string()
    .min(3, 'Mínimo 3 caracteres')
    .regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones'),
})

export function RegisterPage() {
  const navigate = useNavigate()
  const { setAuth } = useAuth()
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const [step, setStep] = useState<1 | 2>(1)
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    businessName: '',
    businessSlug: '',
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (isAuthenticated) return <Navigate to="/" replace />

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }))

  const goToStep2 = (event: FormEvent) => {
    event.preventDefault()
    const parsed = registerSchema.pick({ name: true, email: true, phone: true, password: true })
      .safeParse(form)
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
    setStep(2)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = registerSchema.safeParse(form)
    if (!parsed.success) {
      const errors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0])
        if (!errors[key]) errors[key] = issue.message
      }
      setFieldErrors(errors)
      setStep(1)
      return
    }
    setLoading(true)
    setFormError(null)
    try {
      const response = await api.post<LoginResponse>('/api/v1/auth/register', {
        name: form.name,
        email: form.email,
        phone: form.phone || undefined,
        password: form.password,
        businessName: form.businessName,
        businessSlug: form.businessSlug,
      })
      setAuth(response.data)
      navigate('/', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(
          error.code === 'CONFLICT'
            ? 'El email o el slug ya están en uso'
            : error.message,
        )
      } else {
        setFormError('No se pudo crear la cuenta')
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
          Crea tu cuenta y tu negocio ({step}/2)
        </p>
        <form
          onSubmit={step === 1 ? goToStep2 : handleSubmit}
          className="space-y-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
          noValidate
        >
          {step === 1 ? (
            <>
              <Input
                label="Tu nombre"
                value={form.name}
                onChange={set('name')}
                error={fieldErrors.name}
              />
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={set('email')}
                error={fieldErrors.email}
              />
              <Input
                label="Teléfono (opcional)"
                type="tel"
                value={form.phone}
                onChange={set('phone')}
                error={fieldErrors.phone}
              />
              <Input
                label="Contraseña"
                type="password"
                autoComplete="new-password"
                helper="Mínimo 8 caracteres, con letra y número"
                value={form.password}
                onChange={set('password')}
                error={fieldErrors.password}
              />
              <Button type="submit" className="w-full">
                Continuar
              </Button>
            </>
          ) : (
            <>
              <Input
                label="Nombre del negocio"
                value={form.businessName}
                onChange={set('businessName')}
                error={fieldErrors.businessName}
              />
              <Input
                label="Slug del negocio"
                helper="URL pública: /r/tu-slug"
                value={form.businessSlug}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, businessSlug: e.target.value.toLowerCase() }))
                }
                error={fieldErrors.businessSlug}
              />
              {formError && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {formError}
                </p>
              )}
              <Button type="submit" loading={loading} className="w-full">
                Crear cuenta
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => setStep(1)}
              >
                Volver
              </Button>
            </>
          )}
          <p className="text-center text-sm text-slate-500 dark:text-slate-400">
            ¿Ya tienes cuenta?{' '}
            <Link to="/login" className="font-medium text-brand-600 dark:text-brand-400">
              Inicia sesión
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
