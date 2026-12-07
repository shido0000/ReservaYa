import { Badge, type BadgeTone } from '../ui/Badge'
import type { Plan } from '@reservaya/shared'

const planTone: Record<Plan, BadgeTone> = {
  FREE: 'gray',
  PRO: 'blue',
  ENTERPRISE: 'purple',
}

export function PlanBadge({ plan }: { plan: Plan }) {
  return <Badge tone={planTone[plan]}>{plan}</Badge>
}
