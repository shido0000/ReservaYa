import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function PublicLayout({
  businessName,
  slug,
  phone,
  children,
}: {
  businessName: string
  slug?: string
  phone?: string | null
  children: ReactNode
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-lg items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
              {businessName.slice(0, 1).toUpperCase()}
            </span>
            <div className="leading-tight">
              <p className="text-sm font-bold">{businessName}</p>
              {phone && (
                <a href={`tel:${phone}`} className="text-xs text-slate-500 hover:underline">
                  {phone}
                </a>
              )}
            </div>
          </div>
          {slug && (
            <Link
              to={`/r/${slug}`}
              className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Reservar
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center">
        <p className="text-xs text-slate-400">
          Powered by <span className="font-semibold text-slate-500">ReservaYa</span>
        </p>
      </footer>
    </div>
  )
}
