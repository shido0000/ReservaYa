import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'

export function BusinessSwitcher() {
  const { businesses, activeBusiness, switchBusiness } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  if (!activeBusiness) return null

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <span className="max-w-[12rem] truncate">{activeBusiness.name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute left-0 z-40 mt-1 w-64 rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
        >
          {businesses.map((business) => (
            <li key={business.id}>
              <button
                type="button"
                role="option"
                aria-selected={business.id === activeBusiness.id}
                onClick={() => {
                  setOpen(false)
                  if (business.id !== activeBusiness.id) void switchBusiness(business.id)
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="truncate">{business.name}</span>
                {business.id === activeBusiness.id && (
                  <span className="ml-2 text-xs text-brand-600 dark:text-brand-400">✓</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
