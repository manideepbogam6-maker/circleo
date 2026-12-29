import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface IntegrationNoteProps {
  message: string;
  className?: string;
}

export function IntegrationNote({ message, className }: IntegrationNoteProps) {
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/[0.07] px-3.5 py-2.5 text-xs text-lavender',
        className
      )}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lavender" />
      <p className="leading-relaxed text-muted-foreground">
        <span className="font-medium text-lavender">UI Ready · </span>
        {message}
      </p>
    </div>
  );
}
