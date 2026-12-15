export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--player-h)+18px)] z-70 flex justify-center px-4"
    >
      <p className="glass-dock flex max-w-md animate-fade-in items-center gap-2.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-foreground">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
        <span>{message}</span>
      </p>
    </div>
  )
}
