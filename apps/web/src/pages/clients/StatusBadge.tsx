import { Badge, type BadgeTone } from '../../components/ui/Badge'
import type { AppointmentStatus } from '@reservaya/shared'

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  ATTENDED: 'Atendida',
  NO_SHOW: 'No asistió',
  CANCELLED: 'Cancelada',
  CONFLICTED: 'En conflicto',
}

const STATUS_TONES: Record<AppointmentStatus, BadgeTone> = {
  PENDING: 'amber',
  CONFIRMED: 'blue',
  ATTENDED: 'green',
  NO_SHOW: 'red',
  CANCELLED: 'gray',
  CONFLICTED: 'purple',
}

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>
}
