import { useState, type ReactNode } from 'react'
import clsx from 'clsx'

export function Tooltip({
  label,
  children,
  side = 'top',
}: {
  label: string
  children: ReactNode
  side?: 'top' | 'bottom'
}) {
  const [visible, setVisible] = useState(false)

  return (
    <span className="relative inline-flex">
      <span
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => setVisible(true)}
        onBlur={() => setVisible(false)}
        className="inline-flex"
      >
        {children}
      </span>
      {visible && (
        <span
          role="tooltip"
          className={clsx(
            'pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white shadow dark:bg-slate-700',
            side === 'top' ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          {label}
        </span>
      )}
    </span>
  )
}
