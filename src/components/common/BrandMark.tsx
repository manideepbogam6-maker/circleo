import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  showWordmark?: boolean;
  showTagline?: boolean;
}

export function BrandMark({
  className,
  showWordmark = true,
  showTagline = false,
}: BrandMarkProps) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-gradient-to-br from-primary/25 via-lavender-muted/60 to-card shadow-glow-sm"
        aria-hidden="true"
      >
        <div className="h-4 w-4 rounded-full border-2 border-lavender" />
        <div className="absolute h-1.5 w-1.5 rounded-full bg-primary" />
      </div>
      {showWordmark && (
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-[0.18em] text-foreground">CIRCLEO</p>
          {showTagline && (
            <p className="truncate text-[11px] text-muted-foreground">
              Your circle. Your memories. Your world.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
