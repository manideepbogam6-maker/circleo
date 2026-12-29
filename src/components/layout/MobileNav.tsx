import { NavLink } from 'react-router-dom';
import { Bell, PenSquare, Settings } from 'lucide-react';
import { BrandMark } from '@/components/common/BrandMark';
import { Button } from '@/components/ui/button';
import { mobileNavItems } from '@/config/navigation';
import { cn } from '@/lib/utils';

export function MobileTopBar({ onCreatePost }: { onCreatePost: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between border-b border-border/80 bg-background/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
      <NavLink to="/" className="focus-ring rounded-lg">
        <BrandMark />
      </NavLink>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={onCreatePost}
          aria-label="New post"
          className="text-lavender"
        >
          <PenSquare className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" asChild aria-label="Notifications">
          <NavLink to="/notifications">
            <Bell className="h-4 w-4" />
          </NavLink>
        </Button>
        <Button variant="ghost" size="icon" asChild aria-label="Privacy & Security">
          <NavLink to="/settings">
            <Settings className="h-4 w-4" />
          </NavLink>
        </Button>
      </div>
    </header>
  );
}

export function MobileBottomNav() {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-center px-1">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors',
                  isActive ? 'text-lavender' : 'text-muted-foreground hover:text-foreground'
                )
              }
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
