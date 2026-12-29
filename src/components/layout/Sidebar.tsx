import { Lock, LogOut, PenSquare } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { BrandMark } from '@/components/common/BrandMark';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  primaryNavItems,
  secondaryNavItems,
  spaceNavItems,
  type NavItem,
} from '@/config/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

function SidebarNavItem({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all focus-ring',
          isActive
            ? 'border border-primary/40 bg-primary/15 text-foreground shadow-glow-sm'
            : 'border border-transparent text-muted-foreground hover:bg-secondary/75 hover:text-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-lavender' : 'text-current')} />
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ onCreatePost }: { onCreatePost: () => void }) {
  const { user, signOut } = useAuth();
  const initials = user?.email ? user.email.slice(0, 2).toUpperCase() : 'ME';

  return (
    <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-border/80 lg:bg-card/60 lg:backdrop-blur-md">
      <div className="flex h-full flex-col overflow-y-auto p-4">
        <div className="px-2 py-2">
          <NavLink to="/" className="block focus-ring rounded-lg">
            <BrandMark showTagline />
          </NavLink>
        </div>

        <Button
          onClick={onCreatePost}
          className="mt-4 w-full bg-gradient-brand text-white shadow-glow-sm hover:opacity-95"
        >
          <PenSquare className="h-4 w-4" />
          New post
        </Button>

        <nav className="mt-5 flex flex-1 flex-col gap-5" aria-label="Primary navigation">
          <div className="space-y-0.5">
            {primaryNavItems.map((item) => (
              <SidebarNavItem key={item.to} item={item} />
            ))}
          </div>

          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">
              Spaces
            </p>
            <div className="space-y-0.5">
              {spaceNavItems.map((item) => (
                <SidebarNavItem key={item.to} item={item} />
              ))}
            </div>
          </div>

          <div className="space-y-0.5">
            <Separator className="mb-3" />
            {secondaryNavItems.map((item) => (
              <SidebarNavItem key={item.to} item={item} />
            ))}
          </div>
        </nav>

        <div className="mt-auto space-y-3 pt-4">
          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-secondary/45 px-3 py-2 text-xs text-muted-foreground">
            <Lock className="h-3.5 w-3.5 shrink-0 text-lavender" />
            <span>Private · Invite-only</span>
          </div>

          {user && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-secondary/40 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar className="h-8 w-8">
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <p className="truncate text-xs font-medium text-foreground">{user.email}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => void signOut()}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
