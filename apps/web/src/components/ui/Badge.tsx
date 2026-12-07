import type { ReactNode } from 'react'
import clsx from 'clsx'

export type BadgeTone = 'gray' | 'green' | 'blue' | 'amber' | 'red' | 'purple'

const toneClasses: Record<BadgeTone, string> = {
  gray: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
  blue: 'bg-brand-100 text-brand-700 dark:bg-brand-900/50 dark:text-brand-300',
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
  red: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300',
  purple: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300',
}

export function Badge({
  tone = 'gray',
  children,
}: {
  tone?: BadgeTone
  children: ReactNode
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        toneClasses[tone],
      )}
    >
      {children}
    </span>
  )
}
