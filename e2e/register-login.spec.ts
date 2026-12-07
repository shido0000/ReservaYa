import { expect, test } from '@playwright/test'
import { loginViaUi } from './helpers'

test.describe('Registro y login (E2E)', () => {
  test('registro → dashboard → logout → login → dashboard', async ({ page }) => {
    const email = `e2e-reg-${Date.now()}@e2e.cu`
    const slug = `e2e-reg-${Date.now()}`

    // Registro (wizard 2 pasos)
    await page.goto('/register')
    await page.getByLabel('Tu nombre').fill('Owner E2E')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Contraseña').fill('Contrasena123')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByLabel('Nombre del negocio').fill('Barbería E2E')
    await page.getByLabel('Slug del negocio').fill(slug)
    await page.getByRole('button', { name: 'Crear cuenta' }).click()

    // Un negocio nuevo sin configurar entra al wizard de onboarding (paso 1:
    // "Bienvenido a ReservaYa"). Lo saltamos: el asistente marca onboardedAt.
    await expect(page.getByRole('heading', { name: /Bienvenido a ReservaYa/ })).toBeVisible()
    await page.getByRole('button', { name: 'Saltar' }).click()
    await expect(page).toHaveURL(/\/agenda/)

    // Logout
    await page.getByRole('button', { name: 'Menú de usuario' }).click()
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page).toHaveURL(/\/login/)

    // Login con las mismas credenciales
    await loginViaUi(page, email, 'Contrasena123')
    await expect(page.getByRole('heading', { name: /Bienvenido a ReservaYa/ })).toBeVisible()
  })

  test('login con credenciales incorrectas muestra error', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill('owner@demo.cu')
    await page.getByLabel('Contraseña').fill('Incorrecta123')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })
})
