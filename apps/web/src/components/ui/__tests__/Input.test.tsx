import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Input } from '../Input'

describe('Input', () => {
  it('renderiza label y helper', () => {
    render(<Input label="Email" helper="Tu email" />)
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByText('Tu email')).toBeInTheDocument()
  })

  it('muestra el error y aria-invalid', () => {
    render(<Input label="Email" error="Email inválido" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Email inválido')
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })
})
