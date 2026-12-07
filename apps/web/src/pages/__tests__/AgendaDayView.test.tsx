import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { AgendaDayView } from '../agenda/AgendaDayView'
import type { AppointmentWithRefs } from '../../types/api'

const employee = {
  id: 'e1',
  businessId: 'b1',
  name: 'Carlos',
  color: '#3B82F6',
  isActive: true,
  createdAt: '',
  updatedAt: '',
}

const appointment = {
  id: 'a1',
  businessId: 'b1',
  clientId: 'c1',
  employeeId: 'e1',
  serviceId: 's1',
  startAt: '2026-07-15T10:00:00.000Z',
  durationMin: 30,
  status: 'CONFIRMED' as const,
  notes: null,
  priceCUP: 500,
  priceUSD: 2,
  paymentMethod: null,
  paidCUP: null,
  code: null,
  clientMutationId: 'm1',
  createdAt: '',
  updatedAt: '',
  client: {
    id: 'c1',
    businessId: 'b1',
    name: 'Yanet Pérez',
    phone: '+5351234567',
    email: null,
    notes: null,
    tags: [],
    createdAt: '',
    updatedAt: '',
  },
  employee,
  service: {
    id: 's1',
    businessId: 'b1',
    name: 'Corte',
    durationMin: 30,
    priceCUP: 500,
    priceUSD: 2,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
} as unknown as AppointmentWithRefs

describe('AgendaDayView', () => {
  it('renderiza la cita en su columna con cliente y servicio', () => {
    render(
      <AgendaDayView
        date="2026-07-15"
        employees={[employee]}
        appointments={[appointment]}
        onCreateAt={vi.fn()}
        onSelect={vi.fn()}
        onMove={vi.fn()}
      />,
    )
    expect(screen.getByTestId('agenda-day-view')).toBeInTheDocument()
    expect(screen.getByText('Carlos')).toBeInTheDocument()
    expect(screen.getByText(/Yanet Pérez/)).toBeInTheDocument()
    expect(screen.getByText('Corte')).toBeInTheDocument()
  })

  it('click en slot vacío abre la creación con hora y empleado prellenados', () => {
    const onCreateAt = vi.fn()
    render(
      <AgendaDayView
        date="2026-07-15"
        employees={[employee]}
        appointments={[appointment]}
        onCreateAt={onCreateAt}
        onSelect={vi.fn()}
        onMove={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByTestId('agenda-column-e1'))
    expect(onCreateAt).toHaveBeenCalledWith('e1', '2026-07-15T08:00:00.000Z')
  })

  it('click en una cita abre el detalle', () => {
    const onSelect = vi.fn()
    render(
      <AgendaDayView
        date="2026-07-15"
        employees={[employee]}
        appointments={[appointment]}
        onCreateAt={vi.fn()}
        onSelect={onSelect}
        onMove={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByTitle('Yanet Pérez · Corte'))
    expect(onSelect).toHaveBeenCalledWith(appointment)
  })
})
