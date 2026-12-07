import { QueryCache, MutationCache, QueryClient } from '@tanstack/react-query'
import { useUiStore } from '../stores/ui.store'

function notifyError(error: unknown) {
  const message =
    error instanceof Error ? error.message : 'Ocurrió un error inesperado'
  useUiStore.getState().addToast({ type: 'error', message })
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: notifyError,
  }),
  mutationCache: new MutationCache({
    onError: notifyError,
  }),
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
    mutations: {
      // Las mutaciones gestionan su propio modo offline vía runOrQueue
      // (cola en Dexie + write-through local): TanStack Query NO debe
      // pausarlas cuando navigator.onLine es false.
      networkMode: 'always',
    },
  },
})
