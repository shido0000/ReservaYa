import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useAuthStore } from '../stores/auth.store'
import type { SubscriptionState } from '../types/api'

export function useSubscription() {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  return useQuery<SubscriptionState>({
    queryKey: ['subscription', businessId],
    queryFn: async () => {
      const response = await api.get<SubscriptionState>('/api/v1/subscriptions/me')
      return response.data
    },
    enabled: Boolean(businessId),
  })
}
