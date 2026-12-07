import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import type { Service } from '@reservaya/shared'
import type { ServiceInput } from '../../hooks/useServices'

export function ServiceModal({
  open,
  service,
  onClose,
  onSubmit,
  loading,
}: {
  open: boolean
  service: Service | null
  onClose: () => void
  onSubmit: (input: ServiceInput) => Promise<void>
  loading?: boolean
}) {
  const [name, setName] = useState('')
  const [durationMin, setDurationMin] = useState(30)
  const [priceCUP, setPriceCUP] = useState(0)
  const [priceUSD, setPriceUSD] = useState(0)
  const [isActive, setIsActive] = useState(true)
  const [error, setError] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setName(service?.name ?? '')
    setDurationMin(service?.durationMin ?? 30)
    setPriceCUP(service?.priceCUP ?? 0)
    setPriceUSD(service?.priceUSD ?? 0)
    setIsActive(service?.isActive ?? true)
    setError({})
  }, [open, service])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const errors: Record<string, string> = {}
    if (name.trim().length < 2) errors.name = 'Mínimo 2 caracteres'
    if (durationMin < 5 || durationMin > 480) errors.durationMin = 'Entre 5 y 480 minutos'
    setError(errors)
    if (Object.keys(errors).length > 0) return
    await onSubmit({
      name: name.trim(),
      durationMin,
      priceCUP: Number(priceCUP),
      priceUSD: Number(priceUSD),
      isActive,
    })
  }

  return (
    <Modal open={open} onClose={onClose} title={service ? 'Editar servicio' : 'Nuevo servicio'}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error.name}
        />
        <Input
          label="Duración (minutos)"
          type="number"
          min={5}
          max={480}
          value={durationMin}
          onChange={(e) => setDurationMin(Number(e.target.value))}
          error={error.durationMin}
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Precio CUP"
            type="number"
            min={0}
            value={priceCUP}
            onChange={(e) => setPriceCUP(Number(e.target.value))}
          />
          <Input
            label="Precio USD"
            type="number"
            min={0}
            step="0.01"
            value={priceUSD}
            onChange={(e) => setPriceUSD(Number(e.target.value))}
          />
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
