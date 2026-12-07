import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-6xl font-bold text-brand-600 dark:text-brand-400">404</p>
      <h1 className="text-xl font-semibold">Página no encontrada</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        La ruta que buscas no existe o fue movida.
      </p>
      <Link to="/" className="text-sm font-medium text-brand-600 dark:text-brand-400">
        Volver al inicio
      </Link>
    </div>
  )
}
