import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../lib/sync', () => ({
  pull: vi.fn(async () => null),
  startSyncLoop: vi.fn(() => () => undefined),
  queueMutation: vi.fn(),
}))

import { AppShell } from '../AppShell'
import { useAuthStore } from '../../../stores/auth.store'

describe('AppShell', () => {
  it('renderiza sidebar con los links principales', () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'a@b.cu', phone: null, name: 'Ana', createdAt: '', updatedAt: '' },
      businesses: [
        { id: 'b1', name: 'Demo', slug: 'demo', plan: 'PRO', role: 'OWNER' },
      ],
      activeBusinessId: 'b1',
      accessToken: 'access',
      refreshToken: 'refresh',
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <AppShell />
      </MemoryRouter>,
    )

    for (const label of ['Dashboard', 'Agenda', 'Empleados', 'Servicios', 'Clientes', 'Ajustes', 'Facturación']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0)
    }
    expect(screen.getByText('Demo')).toBeInTheDocument()
    expect(screen.getByText('PRO')).toBeInTheDocument()
  })
})
