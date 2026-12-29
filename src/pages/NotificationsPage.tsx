import * as React from 'react';
import { Bell, Check, CheckCheck, Trash2 } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  deleteNotification,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationRow,
} from '@/services/notifications';

const TYPE_LABELS: Record<NotificationRow['type'], string> = {
  friend_request: 'Friend request',
  friend_accepted: 'Friend accepted',
  circle_invite: 'Circle invite',
  circle_joined: 'Circle joined',
  post_comment: 'Comment',
  post_reaction: 'Reaction',
  message: 'Message',
  task_assigned: 'Task assigned',
  capsule_unlocked: 'Capsule unlocked',
  event_invite: 'Event',
  poll_created: 'Poll',
};

export function NotificationsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = React.useState<NotificationRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const rows = await listMyNotifications();
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!supabase || !user) return;
    const channel = supabase
      .channel(`notif:${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const incoming = payload.new as NotificationRow;
          setItems((prev) => (prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]));
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [user]);

  const unreadCount = items.filter((n) => !n.read_at).length;

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
      );
    } catch (err) {
      toast({
        title: 'Could not mark read',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleMarkAll = async () => {
    if (!user) return;
    try {
      await markAllNotificationsRead(user.id);
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? now })));
      toast({ title: 'All notifications marked read', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Could not update notifications',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteNotification(id);
      setItems((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      toast({
        title: 'Could not delete notification',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Friend requests, messages, memory activity, tasks, events, and capsule unlocks."
        actions={
          unreadCount > 0 ? (
            <Button variant="outline" size="sm" onClick={() => void handleMarkAll()}>
              <CheckCheck className="h-4 w-4" />
              Mark all read ({unreadCount})
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="You are all caught up"
          description="Activity from your friends, circles, tasks, events, and time capsules will appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <Card
              key={n.id}
              className={cn(
                'border-border/80 transition-colors',
                n.read_at ? 'bg-card/60' : 'border-primary/40 bg-primary/[0.06]'
              )}
            >
              <CardContent className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant={n.read_at ? 'secondary' : 'default'} className="text-[10px]">
                      {TYPE_LABELS[n.type]}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-foreground">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>}
                </div>
                <div className="flex items-center gap-1">
                  {!n.read_at && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Mark as read"
                      onClick={() => void handleMarkRead(n.id)}
                    >
                      <Check className="h-4 w-4 text-lavender" />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete notification"
                    onClick={() => void handleDelete(n.id)}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
