import { expect, type Page, type APIRequestContext } from '@playwright/test'

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000'
export const DEMO_EMAIL = 'owner@demo.cu'
export const DEMO_PASSWORD = 'Demo123!'

/** Login vía UI (formulario /login) y espera el dashboard. */
export async function loginViaUi(page: Page, email = DEMO_EMAIL, password = DEMO_PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /Bienvenido a ReservaYa/ })).toBeVisible()
}

/** Crea un negocio + usuario vía API directa (registro). Devuelve credenciales. */
export async function registerViaApi(
  request: APIRequestContext,
  prefix: string,
): Promise<{ email: string; password: string; businessName: string; accessToken: string; refreshToken: string; businessId: string }> {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.cu`
  const password = 'Contrasena123'
  const businessName = `Negocio ${prefix}`
  const res = await request.post(`${API_URL}/api/v1/auth/register`, {
    data: {
      name: `Owner ${prefix}`,
      email,
      password,
      businessName,
      businessSlug: `${prefix}-${Date.now()}`,
    },
  })
  if (res.status() !== 201) {
    throw new Error(`register falló: ${res.status()} ${await res.text()}`)
  }
  const body = await res.json()
  return {
    email,
    password,
    businessName,
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    businessId: body.businesses[0].id,
  }
}

/** Login vía API (para obtener tokens sin UI). */
export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const res = await request.post(`${API_URL}/api/v1/auth/login`, { data: { email, password } })
  expect(res.status()).toBe(200)
  return (await res.json()).accessToken
}

/** Fecha ISO de un día próximo (siempre futuro) a las HH:MM UTC. */
export function futureIso(daysAhead = 7, hour = 10): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + daysAhead)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}
