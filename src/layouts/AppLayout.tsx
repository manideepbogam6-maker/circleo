import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { CreatePostDialog } from '@/components/common/CreatePostDialog';
import { MobileBottomNav, MobileTopBar } from '@/components/layout/MobileNav';
import { Sidebar } from '@/components/layout/Sidebar';

export function AppLayout() {
  const [composerOpen, setComposerOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen bg-transparent">
      <Sidebar onCreatePost={() => setComposerOpen(true)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar onCreatePost={() => setComposerOpen(true)} />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
          <div className="animate-fade-in">
            <Outlet context={{ openComposer: () => setComposerOpen(true) }} />
          </div>
        </main>
        <MobileBottomNav />
      </div>
      <CreatePostDialog open={composerOpen} onOpenChange={setComposerOpen} />
    </div>
  );
}
