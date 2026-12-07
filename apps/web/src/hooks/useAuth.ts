import { useAuthStore, selectActiveBusiness, selectIsAuthenticated } from '../stores/auth.store'

export function useAuth() {
  const user = useAuthStore((state) => state.user)
  const businesses = useAuthStore((state) => state.businesses)
  const activeBusinessId = useAuthStore((state) => state.activeBusinessId)
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const activeBusiness = useAuthStore(selectActiveBusiness)
  const setAuth = useAuthStore((state) => state.setAuth)
  const setTokens = useAuthStore((state) => state.setTokens)
  const setActiveBusiness = useAuthStore((state) => state.setActiveBusiness)
  const switchBusiness = useAuthStore((state) => state.switchBusiness)
  const logout = useAuthStore((state) => state.logout)

  return {
    user,
    businesses,
    activeBusinessId,
    activeBusiness,
    isAuthenticated,
    setAuth,
    setTokens,
    setActiveBusiness,
    switchBusiness,
    logout,
  }
}
