import { expect, test } from '@playwright/test'
import { loginViaUi } from './helpers'

function futureDateInput(daysAhead = 7): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + daysAhead)
  return d.toISOString().slice(0, 10)
}

test.describe('Ciclo completo de cita (E2E)', () => {
  test('crear empleado → servicio → cliente → cita → confirmar → atender', async ({ page }) => {
    await loginViaUi(page)
    const stamp = Date.now().toString().slice(-6)

    // --- Empleado ---
    await page.goto('/employees')
    await page.getByRole('button', { name: 'Nuevo empleado' }).first().click()
    await page.getByLabel('Nombre').fill(`Barbero E2E ${stamp}`)
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(`Barbero E2E ${stamp}`)).toBeVisible()

    // --- Servicio ---
    await page.goto('/services')
    await page.getByRole('button', { name: 'Nuevo servicio' }).first().click()
    await page.getByLabel('Nombre').fill(`Corte E2E ${stamp}`)
    await page.getByLabel('Duración (minutos)').fill('30')
    await page.getByLabel('Precio CUP').fill('500')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(`Corte E2E ${stamp}`)).toBeVisible()

    // --- Cliente ---
    await page.goto('/clients')
    await page.getByRole('button', { name: 'Nuevo cliente' }).click()
    await page.getByLabel('Nombre').fill(`Cliente E2E ${stamp}`)
    await page.getByLabel('Teléfono').fill(`+53 5${stamp}0`)
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(`Cliente E2E ${stamp}`).first()).toBeVisible()

    // --- Cita ---
    await page.goto('/agenda')
    // La agenda muestra el día actual: avanzamos a la fecha de la cita (+7 días)
    for (let i = 0; i < 7; i++) {
      await page.getByRole('button', { name: 'Siguiente' }).click()
    }
    await page.getByRole('button', { name: 'Nueva cita' }).click()

    // Las opciones llevan sufijos: "Nombre — teléfono", "Servicio (N min)".
    // Resolvemos el value de la opción por texto parcial.
    const pickOption = async (label: string, text: string) => {
      const combo = page.getByLabel(label, { exact: true })
      const value = await combo
        .locator('option', { hasText: text })
        .first()
        .getAttribute('value')
      await combo.selectOption(value ?? '')
    }
    await pickOption('Cliente', `Cliente E2E ${stamp}`)
    await pickOption('Servicio', `Corte E2E ${stamp}`)
    await pickOption('Empleado', `Barbero E2E ${stamp}`)
    await page.getByLabel('Fecha', { exact: true }).fill(futureDateInput(7))

    // Elegir el primer slot disponible (botón habilitado con texto HH:MM exacto)
    await page
      .locator('button:not([disabled])')
      .filter({ hasText: /^\d{2}:\d{2}$/ })
      .first()
      .click()
    await page.getByRole('button', { name: 'Crear cita' }).click()
    await expect(page.getByText(`Cliente E2E ${stamp}`)).toBeVisible()

    // --- Confirmar ---
    await page.getByText(`Cliente E2E ${stamp}`).first().click()
    await page.getByRole('button', { name: 'Confirmar' }).click()
    await expect(page.getByText('Confirmada').first()).toBeVisible()

    // --- Atender (el detalle se cierra tras cada acción: reabrir) ---
    await page.getByText(`Cliente E2E ${stamp}`).first().click()
    await page.getByRole('button', { name: 'Atender' }).click()
    await expect(page.getByText('Atendida').first()).toBeVisible()
  })
})
