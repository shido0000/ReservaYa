import type { ReactNode } from 'react'
import clsx from 'clsx'

export function Card({
  title,
  actions,
  children,
  className,
}: {
  title?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={clsx(
        'rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700',
        className,
      )}
    >
      {(title || actions) && (
        <header className="mb-4 flex items-center justify-between">
          {title && (
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          )}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}
