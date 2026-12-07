import { expect, test } from '@playwright/test'

test.describe('Reserva pública (E2E)', () => {
  test('/r/barberia-demo: reservar → ver código → consultar cita', async ({ page }) => {
    await page.goto('/r/barberia-demo')

    // La página pública carga sin auth, con el nombre del negocio
    await expect(page.getByText('Barbería Demo').first()).toBeVisible()
    await expect(page.getByText('Powered by ReservaYa')).toBeVisible()

    // Paso 1: servicio (primera tarjeta)
    await page.getByRole('button', { name: /min/ }).first().click()
    await page.getByRole('button', { name: /Continuar/ }).click()

    // Paso 2: "Cualquiera disponible" (por defecto)
    await expect(page.getByText('2. Elige profesional')).toBeVisible()
    await page.getByRole('button', { name: /Continuar/ }).click()

    // Paso 3: fecha futura + slot disponible
    await expect(page.getByText('3. Elige fecha y hora')).toBeVisible()
    const d = new Date()
    d.setUTCDate(d.getUTCDate() + 7)
    await page.getByLabel('Fecha (próximos 30 días)').fill(d.toISOString().slice(0, 10))
    const slot = page.getByRole('button', { name: /^\d{2}:\d{2}$/ }).first()
    await expect(slot).toBeVisible()
    await slot.click()
    await page.getByRole('button', { name: /Continuar/ }).click()

    // Paso 4: datos del cliente
    await expect(page.getByText('4. Tus datos')).toBeVisible()
    const phone = `+53 5${Math.floor(1000000 + Math.random() * 8999999)}`
    await page.getByLabel('Nombre').fill('Cliente Público E2E')
    await page.getByLabel('Teléfono').fill(phone)
    await page.getByRole('button', { name: 'Confirmar reserva' }).click()

    // Pantalla de éxito con código de 6 caracteres
    const code = await page.getByTestId('booking-code').textContent()
    expect(code).toBeTruthy()
    expect(code).toHaveLength(6)

    // Consultar mi cita
    await page.getByRole('link', { name: 'Consultar mi cita' }).click()
    await expect(page.getByText('Cliente Público E2E')).toBeVisible()
    await expect(page.getByText(code!)).toBeVisible()
    await expect(page.getByText('Pendiente')).toBeVisible()
  })

  test('slug inexistente muestra mensaje claro (404)', async ({ page }) => {
    await page.goto('/r/no-existe-xyz')
    await expect(page.getByText('Esta página de reservas no está disponible')).toBeVisible()
  })
})
