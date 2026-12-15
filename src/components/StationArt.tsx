import { useState } from 'react'
import { avatarUrl, type ThemeMode } from '../theme'
import type { RadioStation } from '../services/radioApi'
import { cn } from '../lib/cn'

type Props = { station: RadioStation; theme: ThemeMode; className?: string; mono?: boolean }

const usable = (favicon?: string) => (favicon?.startsWith('https://') ? favicon : null)

/** Framed station logo, optionally monochrome ink; falls back to an offline-safe letterplate when missing, http-only, or broken. */
export function StationArt({ station, theme, className, mono = false }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = usable(station.favicon)
  const showLogo = src !== null && failed !== src
  return (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border',
        showLogo ? 'bg-white' : 'bg-surface-raised',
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
          className={cn('size-full object-contain p-1.5', mono && 'grayscale')}
        />
      ) : (
        <img src={avatarUrl(theme, station.name)} alt="" className="size-full object-cover" />
      )}
    </span>
  )
}
