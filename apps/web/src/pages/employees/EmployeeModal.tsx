import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import type { Employee } from '@reservaya/shared'
import type { EmployeeInput } from '../../hooks/useEmployees'

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export function EmployeeModal({
  open,
  employee,
  onClose,
  onSubmit,
  loading,
}: {
  open: boolean
  employee: Employee | null
  onClose: () => void
  onSubmit: (input: EmployeeInput) => Promise<void>
  loading?: boolean
}) {
  const [name, setName] = useState('')
  const [color, setColor] = useState('#3B82F6')
  const [isActive, setIsActive] = useState(true)
  const [error, setError] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setName(employee?.name ?? '')
    setColor(employee?.color ?? '#3B82F6')
    setIsActive(employee?.isActive ?? true)
    setError({})
  }, [open, employee])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const errors: Record<string, string> = {}
    if (name.trim().length < 2) errors.name = 'Mínimo 2 caracteres'
    if (!HEX_COLOR_RE.test(color)) errors.color = 'Color hex #RRGGBB'
    setError(errors)
    if (Object.keys(errors).length > 0) return
    await onSubmit({ name: name.trim(), color, isActive })
  }

  return (
    <Modal open={open} onClose={onClose} title={employee ? 'Editar empleado' : 'Nuevo empleado'}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error.name}
        />
        <div className="flex items-end gap-3">
          <div className="w-24">
            <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Color
            </label>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-full cursor-pointer rounded-md border border-slate-300 dark:border-slate-600"
            />
          </div>
          <Input value={color} onChange={(e) => setColor(e.target.value)} error={error.color} />
        </div>
        <Select
          label="Estado"
          value={isActive ? '1' : '0'}
          onChange={(e) => setIsActive(e.target.value === '1')}
        >
          <option value="1">Activo</option>
          <option value="0">Inactivo</option>
        </Select>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={loading}>
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
