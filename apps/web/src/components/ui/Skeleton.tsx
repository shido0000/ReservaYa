import clsx from 'clsx'

export function Skeleton({
  variant = 'rect',
  className,
}: {
  variant?: 'rect' | 'circle' | 'text'
  className?: string
}) {
  return (
    <div
      aria-hidden="true"
      className={clsx(
        'animate-pulse bg-slate-200 dark:bg-slate-700',
        variant === 'circle' && 'rounded-full',
        variant === 'text' && 'h-4 rounded',
        variant === 'rect' && 'rounded-md',
        className,
      )}
    />
  )
}
