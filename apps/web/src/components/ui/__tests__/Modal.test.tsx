import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Modal } from '../Modal'

describe('Modal', () => {
  it('no renderiza nada cuando está cerrado', () => {
    render(
      <Modal open={false} onClose={() => undefined}>
        contenido
      </Modal>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renderiza título y cierra con Escape', () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="Confirmar">
        contenido
      </Modal>,
    )
    expect(screen.getByRole('dialog', { name: 'Confirmar' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('cierra al hacer clic en el backdrop', () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose}>
        contenido
      </Modal>,
    )
    fireEvent.click(screen.getByTestId('modal-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
