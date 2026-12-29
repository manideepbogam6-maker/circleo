import { Outlet } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { BrandMark } from '@/components/common/BrandMark';

export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6 animate-fade-in">
        <div className="flex flex-col items-center text-center">
          <BrandMark showWordmark={false} className="mb-3" />
          <h1 className="text-xl font-semibold tracking-[0.22em] text-foreground">CIRCLEO</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your circle. Your memories. Your world.
          </p>
        </div>

        <Outlet />

        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5 text-lavender" />
          <span>Invite-only private network. No public profiles or discovery.</span>
        </div>
      </div>
    </div>
  );
}
