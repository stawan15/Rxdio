import { useState } from 'react'
import { avatarUrl, type ThemeMode } from '../theme'
import type { RadioStation } from '../services/radioApi'
import { cn } from '../lib/cn'

type Props = { station: RadioStation; theme: ThemeMode; className?: string; mono?: boolean }

const usable = (favicon?: string) => (favicon?.startsWith('https://') ? favicon : null)

/** Architectural square station emblem; falls back to an offline-safe serif letterplate. */
export function StationArt({ station, theme, className, mono = false }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = usable(station.favicon)
  const showLogo = src !== null && failed !== src
  return (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-border',
        showLogo ? 'bg-white' : 'bg-surface-muted',
        className,
      )}
    >
      {showLogo ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
          className={cn('size-full object-contain p-1.5', mono && 'grayscale contrast-95')}
        />
      ) : (
        <img src={avatarUrl(theme, station.name)} alt="" className="size-full object-cover" />
      )}
    </span>
  )
}
