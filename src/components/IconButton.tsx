import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../lib/cn'
import { Icon, type IconName } from './icons'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: IconName
  label: string
  active?: boolean
  size?: 'md' | 'lg'
  filled?: boolean
}

/** Tactile machined icon key with a 44px+ touch target (zero neon glow). */
export function IconButton({ icon, label, active, size = 'md', filled, className, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'flex shrink-0 cursor-pointer items-center justify-center rounded-[2px] transition-[background-color,color,transform,opacity] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-35',
        size === 'lg'
          ? 'size-15 bg-foreground text-surface hover:bg-accent hover:text-accent-fg'
          : 'size-11 text-foreground hover:bg-surface-muted',
        active && size === 'md' && 'text-heart hover:bg-selected',
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size === 'lg' ? 26 : 19} filled={filled} />
    </button>
  )
}
