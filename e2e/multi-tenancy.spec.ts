import { expect, test } from '@playwright/test'
import { API_URL, apiLogin, loginViaUi, registerViaApi } from './helpers'

test.describe('Multi-tenancy (E2E)', () => {
  test('usuario del negocio A no puede acceder a datos del negocio B', async ({ page, request }) => {
    // Dos negocios creados vía API directa
    const businessA = await registerViaApi(request, 'mta')
    const businessB = await registerViaApi(request, 'mtb')

    // B crea un cliente (recurso privado)
    const tokenB = await apiLogin(request, businessB.email, businessB.password)
    const createdB = await request.post(`${API_URL}/api/v1/clients`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { name: 'Cliente Privado B', phone: '+53 59998877' },
    })
    expect(createdB.status()).toBe(201)
    const clientIdB = (await createdB.json()).id

    // Login como A en el navegador
    const tokenA = await apiLogin(request, businessA.email, businessA.password)
    await loginViaUi(page, businessA.email, businessA.password)

    // A intenta leer el cliente de B vía la API → 404
    const readRes = await page.request.get(`${API_URL}/api/v1/clients/${clientIdB}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })
    expect(readRes.status()).toBe(404)

    // A intenta modificar el cliente de B → 404
    const patchRes = await page.request.patch(`${API_URL}/api/v1/clients/${clientIdB}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { name: 'Hackeado' },
    })
    expect(patchRes.status()).toBe(404)

    // La lista de A no contiene recursos de B
    const listRes = await page.request.get(`${API_URL}/api/v1/clients?q=Privado`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })
    const list = await listRes.json()
    expect(list.items.some((item: { id: string }) => item.id === clientIdB)).toBe(false)

    // El sync/pull de A tampoco trae datos de B
    const pullRes = await page.request.get(`${API_URL}/api/v1/sync/pull`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })
    const changes = (await pullRes.json()).changes
    const allIds: string[] = changes.clients.map((c: { id: string }) => c.id)
    expect(allIds).not.toContain(clientIdB)

    // En la UI de A no aparece el cliente de B
    await page.goto('/clients')
    await expect(page.getByText('Cliente Privado B')).toHaveCount(0)
  })
})
