import { useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Textarea } from '../../components/ui/Textarea'
import { useClientMutations } from '../../hooks/useClients'
import { useToast } from '../../hooks/useToast'
import type { Client } from '@reservaya/shared'

const CUBA_PHONE_RE = /^\+53\s?5\d{7}$/

export function ClientModal({
  open,
  client,
  onClose,
}: {
  open: boolean
  client?: Client | null
  onClose: () => void
}) {
  const { create, update } = useClientMutations()
  const toast = useToast()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [tags, setTags] = useState('')
  const [error, setError] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setName(client?.name ?? '')
    setPhone(client?.phone ?? '')
    setEmail(client?.email ?? '')
    setNotes(client?.notes ?? '')
    setTags(client?.tags.join(', ') ?? '')
    setError({})
  }, [open, client])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const errors: Record<string, string> = {}
    if (name.trim().length < 2) errors.name = 'Mínimo 2 caracteres'
    if (!CUBA_PHONE_RE.test(phone.trim())) errors.phone = 'Formato: +53 5xxxxxxx'
    setError(errors)
    if (Object.keys(errors).length > 0) return

    const input = {
      name: name.trim(),
      phone: phone.replace(/\s+/g, ''),
      email: email.trim() || undefined,
      notes: notes.trim() || undefined,
      tags: tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    }
    if (client) {
      await update.mutateAsync({ id: client.id, ...input })
      toast.success('Cliente actualizado')
    } else {
      await create.mutateAsync(input)
      toast.success('Cliente guardado')
    }
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={client ? 'Editar cliente' : 'Nuevo cliente'}>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error.name}
        />
        <Input
          label="Teléfono"
          placeholder="+53 51234567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={error.phone}
        />
        <Input
          label="Email (opcional)"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Textarea
          label="Notas"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <Input
          label="Etiquetas (separadas por coma)"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={create.isPending || update.isPending}>
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
