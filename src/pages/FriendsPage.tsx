import * as React from 'react';
import { Check, Loader2, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/contexts/ToastContext';
import {
  cancelFriendRequest,
  listMyFriendRequests,
  listMyFriends,
  removeFriend,
  respondToFriendRequest,
  sendFriendRequestByUsername,
  type FriendItem,
  type FriendRequestItem,
} from '@/services/friends';

export function FriendsPage() {
  const { toast } = useToast();
  const [friends, setFriends] = React.useState<FriendItem[]>([]);
  const [requests, setRequests] = React.useState<FriendRequestItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [username, setUsername] = React.useState('');
  const [isSending, setIsSending] = React.useState(false);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [friendRows, reqRows] = await Promise.all([
        listMyFriends(),
        listMyFriendRequests(),
      ]);
      setFriends(friendRows);
      setRequests(reqRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load friends.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleSend = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!username.trim()) return;
    setIsSending(true);
    try {
      await sendFriendRequestByUsername(username.trim());
      setUsername('');
      toast({ title: 'Friend request sent', variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not send request',
        description: err instanceof Error ? err.message : 'Check the exact username.',
        variant: 'error',
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleRespond = async (requestId: string, accept: boolean) => {
    try {
      await respondToFriendRequest(requestId, accept);
      toast({
        title: accept ? 'Friend request accepted' : 'Friend request declined',
        variant: accept ? 'success' : 'info',
      });
      await load();
    } catch (err) {
      toast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleCancel = async (requestId: string) => {
    try {
      await cancelFriendRequest(requestId);
      toast({ title: 'Request cancelled', variant: 'info' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not cancel request',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleRemove = async (friendId: string) => {
    try {
      await removeFriend(friendId);
      toast({ title: 'Friend removed', variant: 'info' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not remove friend',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const incoming = requests.filter((r) => r.direction === 'incoming');
  const outgoing = requests.filter((r) => r.direction === 'outgoing');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Friends"
        description="Connect privately by exact username. There is no public user directory."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a friend</CardTitle>
          <CardDescription>Enter the exact username your friend shared with you.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSend(e)} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1">
              <Label htmlFor="friend-username" className="sr-only">
                Exact username
              </Label>
              <Input
                id="friend-username"
                placeholder="Exact username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isSending}
              />
            </div>
            <Button
              type="submit"
              disabled={isSending}
              className="bg-gradient-brand text-white shadow-glow-sm"
            >
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Send request
            </Button>
          </form>
        </CardContent>
      </Card>

      {isLoading ? (
        <PageLoadingSkeleton />
      ) : error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : (
        <div className="space-y-6">
          {(incoming.length > 0 || outgoing.length > 0) && (
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Incoming requests ({incoming.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {incoming.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No incoming requests.</p>
                  ) : (
                    incoming.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-secondary/40 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {req.display_name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {req.username ? `@${req.username}` : 'Member'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Accept request"
                            onClick={() => void handleRespond(req.id, true)}
                          >
                            <Check className="h-4 w-4 text-emerald-400" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Reject request"
                            onClick={() => void handleRespond(req.id, false)}
                          >
                            <X className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Sent requests ({outgoing.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {outgoing.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No pending outgoing requests.</p>
                  ) : (
                    outgoing.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-secondary/40 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {req.display_name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">Pending</p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleCancel(req.id)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          <section>
            <h2 className="mb-3 font-display text-base font-semibold text-foreground">
              Your friends ({friends.length})
            </h2>
            {friends.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No friends connected yet"
                description="Send a private friend request above using a friend's exact username."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {friends.map((friend) => (
                  <Card key={friend.friendship_id} className="bg-card/85">
                    <CardContent className="flex items-center justify-between gap-3 p-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="h-10 w-10">
                          <AvatarFallback>
                            {friend.display_name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {friend.display_name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {friend.username ? `@${friend.username}` : 'Friend'}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Remove friend"
                        title="Remove friend"
                        onClick={() => void handleRemove(friend.friend_id)}
                      >
                        <UserMinus className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
