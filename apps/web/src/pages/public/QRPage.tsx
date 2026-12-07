import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useAuthStore } from '../../stores/auth.store'

function useBusinessSlug(): string | null {
  const activeBusinessId = useAuthStore((state) => state.activeBusinessId)
  const businesses = useAuthStore((state) => state.businesses)
  const active = businesses.find((b) => b.id === activeBusinessId)
  return active?.slug ?? null
}

export function QRPage() {
  const navigate = useNavigate()
  const slug = useBusinessSlug()
  const [copied, setCopied] = useState(false)
  const [shared, setShared] = useState<string | null>(null)

  const qrQuery = useQuery({
    queryKey: ['qr', slug],
    queryFn: async () => {
      const response = await api.get<Blob>('/api/v1/qr', {
        params: { slug },
        responseType: 'blob',
      })
      return URL.createObjectURL(response.data)
    },
    enabled: Boolean(slug),
    staleTime: 5 * 60_000,
  })

  // Liberar el objectURL anterior cuando cambia o al desmontar.
  useEffect(() => {
    const url = qrQuery.data
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [qrQuery.data])

  const publicUrl = slug ? `${window.location.origin}/r/${slug}` : ''

  async function handleCopy() {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setShared('No se pudo copiar el enlace. Cópialo manualmente.')
    }
  }

  async function handleShare() {
    if (!publicUrl) return
    if ('share' in navigator) {
      try {
        await navigator.share({ title: 'ReservaYa', url: publicUrl })
        return
      } catch {
        // El usuario canceló o falló el share: caer a clipboard.
      }
    }
    await handleCopy()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" onClick={() => navigate(-1)} aria-label="Volver">
          ←
        </Button>
        <h1 className="text-xl font-bold">QR de reservas</h1>
      </div>

      <Card title="Tu página pública de reservas">
        {qrQuery.isLoading && (
          <p className="py-8 text-center text-sm text-slate-500">Generando QR…</p>
        )}
        {qrQuery.isError && (
          <p role="alert" className="py-8 text-center text-sm text-red-600">
            No se pudo generar el QR. Intenta de nuevo.
          </p>
        )}
        {qrQuery.data && (
          <div className="flex flex-col items-center gap-4">
            <img
              src={qrQuery.data}
              alt={`Código QR para reservar en ${slug}`}
              data-testid="qr-image"
              className="h-64 w-64 rounded-lg ring-1 ring-slate-200"
            />
            <p className="break-all text-center text-sm font-mono text-brand-700">{publicUrl}</p>
          </div>
        )}

        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
          Imprime este QR y pégalo en tu local. Tus clientes podrán reservar sin llamar.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          {qrQuery.data && (
            <a
              href={qrQuery.data}
              download={`qr-${slug}.png`}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              ⬇️ Descargar PNG
            </a>
          )}
          <Button variant="secondary" onClick={handleCopy}>
            {copied ? '✅ ¡Copiado!' : '🔗 Copiar enlace público'}
          </Button>
          {'share' in navigator && (
            <Button variant="secondary" onClick={handleShare}>
              📤 Compartir
            </Button>
          )}
        </div>

        {shared && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {shared}
          </p>
        )}
      </Card>

      <p className="text-sm text-slate-500 dark:text-slate-400">
        También puedes compartir el enlace directamente:{' '}
        <span className="font-mono">reservaya.app/r/{slug ?? 'tu-negocio'}</span>
      </p>
    </div>
  )
}
