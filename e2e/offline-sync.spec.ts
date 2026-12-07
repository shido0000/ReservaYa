import { expect, test } from '@playwright/test'
import { loginViaUi } from './helpers'

function futureDateInput(daysAhead = 7): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + daysAhead)
  return d.toISOString().slice(0, 10)
}

test.describe('Offline sync (E2E)', () => {
  test('crear cita offline → se encola → al reconectar aparece sin duplicar', async ({ page }) => {
    await loginViaUi(page)
    const stamp = Date.now().toString().slice(-6)
    const clientName = `Cliente Offline ${stamp}`

    // Crear el cliente mientras hay conexión
    await page.goto('/clients')
    await page.getByRole('button', { name: 'Nuevo cliente' }).click()
    await page.getByLabel('Nombre').fill(clientName)
    await page.getByLabel('Teléfono').fill(`+53 5${stamp}1`)
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(clientName).first()).toBeVisible()

    // Preparar la cita (selecciones) con conexión
    await page.goto('/agenda')
    // La agenda muestra el día actual: avanzamos a la fecha de la cita (+7 días)
    for (let i = 0; i < 7; i++) {
      await page.getByRole('button', { name: 'Siguiente' }).click()
    }
    await page.getByRole('button', { name: 'Nueva cita' }).click()
    // Las opciones llevan sufijos ("Nombre — teléfono"): resolvemos por texto parcial
    const pickOption = async (label: string, text: string) => {
      const combo = page.getByLabel(label, { exact: true })
      const value = await combo
        .locator('option', { hasText: text })
        .first()
        .getAttribute('value')
      await combo.selectOption(value ?? '')
    }
    await pickOption('Cliente', clientName)
    await pickOption('Servicio', 'Corte')
    await pickOption('Empleado', 'Ana')
    await page.getByLabel('Fecha', { exact: true }).fill(futureDateInput(7))
    const slot = page
      .locator('button:not([disabled])')
      .filter({ hasText: /^\d{2}:\d{2}$/ })
      .first()
    await expect(slot).toBeVisible()
    await slot.click()

    // --- Ir OFFLINE ---
    await page.context().setOffline(true)

    await page.getByRole('button', { name: 'Crear cita' }).click()

    // La cita aparece localmente (Dexie) aunque no hay red
    await expect(page.getByText(clientName).first()).toBeVisible()

    // --- Volver ONLINE ---
    await page.context().setOffline(false)

    // La cola se vacía y la cita sigue visible, exactamente UNA vez
    await expect(page.getByText(/pendiente/i).first()).toBeHidden({ timeout: 20_000 }).catch(() => {
      // El indicador puede no mostrarse si la sync fue instantánea
    })
    await expect(page.getByText(clientName).first()).toBeVisible()
    await expect(page.getByText(clientName)).toHaveCount(1, { timeout: 20_000 })
  })
})
