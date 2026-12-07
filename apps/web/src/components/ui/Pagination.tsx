import clsx from 'clsx'

export interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
}

export function Pagination({ page, pageSize, total, onChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (totalPages <= 1) return null

  const pages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1,
  )

  return (
    <nav aria-label="Paginación" className="mt-4 flex items-center justify-between">
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {total} resultado{total === 1 ? '' : 's'} · página {page} de {totalPages}
      </p>
      <div className="flex gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className="rounded px-2 py-1 text-sm ring-1 ring-slate-300 disabled:opacity-40 dark:ring-slate-600"
        >
          ‹
        </button>
        {pages.map((p, index) => (
          <span key={p} className="flex items-center">
            {index > 0 && p - pages[index - 1] > 1 && (
              <span className="px-1 text-slate-400">…</span>
            )}
            <button
              type="button"
              onClick={() => onChange(p)}
              className={clsx(
                'min-w-[2rem] rounded px-2 py-1 text-sm ring-1',
                p === page
                  ? 'bg-brand-600 text-white ring-brand-600'
                  : 'ring-slate-300 hover:bg-slate-50 dark:ring-slate-600 dark:hover:bg-slate-800',
              )}
            >
              {p}
            </button>
          </span>
        ))}
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
          className="rounded px-2 py-1 text-sm ring-1 ring-slate-300 disabled:opacity-40 dark:ring-slate-600"
        >
          ›
        </button>
      </div>
    </nav>
  )
}
