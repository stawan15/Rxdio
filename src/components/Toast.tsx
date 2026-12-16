export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--player-h)+16px)] z-70 flex justify-center px-4"
    >
      <p className="flex max-w-md animate-fade-in items-center gap-2.5 rounded-[2px] border border-border border-l-[3px] border-l-accent bg-surface-raised px-4 py-2.5 text-sm font-medium text-foreground shadow-dropdown">
        <span aria-hidden="true" className="size-1.5 shrink-0 bg-accent" />
        <span>{message}</span>
      </p>
    </div>
  )
}
