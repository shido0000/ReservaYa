import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useAuthStore } from '../stores/auth.store'
import type { AvailabilityResponse } from '../types/api'

export function useAvailability(params: {
  date?: string
  serviceId?: string
  employeeId?: string
}) {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const enabled = Boolean(businessId && params.date && params.serviceId)

  return useQuery<AvailabilityResponse>({
    queryKey: ['availability', businessId, params],
    queryFn: async () => {
      const response = await api.get<AvailabilityResponse>('/api/v1/availability', { params })
      return response.data
    },
    enabled,
    staleTime: 15_000,
  })
}
