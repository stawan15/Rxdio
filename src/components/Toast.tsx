export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--player-h)+16px)] z-70 flex justify-center px-4"
    >
      <p className="flex max-w-sm animate-fade-in items-center gap-2.5 rounded-lg border border-border bg-surface-raised px-4 py-2.5 text-sm font-medium shadow-dropdown">
        <span aria-hidden="true" className="h-4 w-[3px] shrink-0 rounded-full bg-accent" />
        {message}
      </p>
    </div>
  )
}
