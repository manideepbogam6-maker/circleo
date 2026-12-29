import * as React from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  PenSquare,
  Shield,
  Trash2,
  UserMinus,
} from 'lucide-react';
import { ErrorState } from '@/components/common/ErrorState';
import { PageLoadingSkeleton } from '@/components/common/LoadingState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  createCircleInvite,
  deleteCircle,
  getCircleById,
  listCircleInvites,
  listCircleMembers,
  removeOrLeaveCircle,
  revokeCircleInvite,
  updateCircleMemberRole,
  type CircleInviteSummary,
  type CircleMemberItem,
  type CircleRole,
  type CircleRow,
  type CreatedCircleInvite,
} from '@/services/circles';

interface OutletCtx {
  openComposer?: () => void;
}

export function CircleDetailPage() {
  const { circleId } = useParams<{ circleId: string }>();
  const navigate = useNavigate();
  const outlet = useOutletContext<OutletCtx>();
  const { user } = useAuth();
  const { toast } = useToast();

  const [circle, setCircle] = React.useState<CircleRow | null>(null);
  const [members, setMembers] = React.useState<CircleMemberItem[]>([]);
  const [invites, setInvites] = React.useState<CircleInviteSummary[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteLabel, setInviteLabel] = React.useState('');
  const [inviteMaxUses, setInviteMaxUses] = React.useState(1);
  const [inviteHours, setInviteHours] = React.useState(72);
  const [createdToken, setCreatedToken] = React.useState<CreatedCircleInvite | null>(null);
  const [isCreatingInvite, setIsCreatingInvite] = React.useState(false);

  const myRole: CircleRole | null =
    members.find((m) => m.user_id === user?.id)?.role ?? null;
  const isOwner = myRole === 'owner';
  const isAdmin = myRole === 'owner' || myRole === 'admin';

  const load = React.useCallback(async () => {
    if (!circleId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [circleData, memberData] = await Promise.all([
        getCircleById(circleId),
        listCircleMembers(circleId),
      ]);
      if (!circleData) {
        setError('Circle not found or you do not have access.');
        return;
      }
      setCircle(circleData);
      setMembers(memberData);

      const me = memberData.find((m) => m.user_id === user?.id);
      if (me?.role === 'owner' || me?.role === 'admin') {
        const inviteData = await listCircleInvites(circleId);
        setInvites(inviteData);
      } else {
        setInvites([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load circle details.');
    } finally {
      setIsLoading(false);
    }
  }, [circleId, user?.id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleCreateInvite = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!circleId) return;
    setIsCreatingInvite(true);
    try {
      const created = await createCircleInvite(
        circleId,
        inviteHours,
        inviteMaxUses,
        inviteLabel.trim() || undefined
      );
      setCreatedToken(created);
      setInviteLabel('');
      toast({
        title: 'Secure invite created',
        description: 'Copy this token now — only its SHA-256 hash is stored.',
        variant: 'success',
      });
      await load();
    } catch (err) {
      toast({
        title: 'Could not create invite',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleCopyToken = async (value: string) => {
    await navigator.clipboard.writeText(value);
    toast({ title: 'Invite token copied', variant: 'success' });
  };

  const handleRevoke = async (inviteId: string) => {
    try {
      await revokeCircleInvite(inviteId);
      toast({ title: 'Invite revoked', variant: 'info' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not revoke invite',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleRoleToggle = async (member: CircleMemberItem) => {
    if (!circleId || !isOwner) return;
    const nextRole: CircleRole = member.role === 'admin' ? 'member' : 'admin';
    try {
      await updateCircleMemberRole(circleId, member.user_id, nextRole);
      toast({ title: `Role updated to ${nextRole}`, variant: 'success' });
      await load();
    } catch (err) {
      toast({
        title: 'Could not update role',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleRemoveOrLeave = async (targetUserId: string, isSelf: boolean) => {
    if (!circleId) return;
    try {
      await removeOrLeaveCircle(circleId, targetUserId);
      if (isSelf) {
        toast({ title: 'You left the circle', variant: 'info' });
        navigate('/circles', { replace: true });
        return;
      }
      toast({ title: 'Member removed', variant: 'info' });
      await load();
    } catch (err) {
      toast({
        title: isSelf ? 'Could not leave circle' : 'Could not remove member',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDeleteCircle = async () => {
    if (!circleId || !isOwner) return;
    try {
      await deleteCircle(circleId);
      toast({ title: 'Circle deleted', variant: 'info' });
      navigate('/circles', { replace: true });
    } catch (err) {
      toast({
        title: 'Could not delete circle',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  if (isLoading) return <PageLoadingSkeleton />;
  if (error || !circle) {
    return (
      <div className="space-y-4">
        <Link
          to="/circles"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-lavender"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Circles
        </Link>
        <ErrorState description={error ?? 'Circle not found.'} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/circles"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-lavender"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to My Circles
      </Link>

      <PageHeader
        title={circle.name}
        description={circle.description ?? 'Private invite-only circle.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <Button
                variant="outline"
                onClick={() => {
                  setCreatedToken(null);
                  setInviteOpen(true);
                }}
              >
                <KeyRound className="h-4 w-4" />
                Invite
              </Button>
            )}
            <Button
              onClick={() => outlet?.openComposer?.()}
              className="bg-gradient-brand text-white shadow-glow-sm"
            >
              <PenSquare className="h-4 w-4" />
              New post
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Members ({members.length})</CardTitle>
            <CardDescription>Only authorized circle members can see this list.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {members.map((member) => {
              const isSelf = member.user_id === user?.id;
              const canManageRole = isOwner && member.role !== 'owner' && !isSelf;
              const canRemove =
                !isSelf &&
                member.role !== 'owner' &&
                (isOwner || (isAdmin && member.role === 'member'));

              return (
                <div
                  key={member.user_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-secondary/40 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarFallback>
                        {member.display_name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {member.display_name}
                        {isSelf && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {member.username ? `@${member.username}` : 'Circle member'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={member.role === 'member' ? 'secondary' : 'default'}>
                      {member.role}
                    </Badge>
                    {canManageRole && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title={member.role === 'admin' ? 'Demote to member' : 'Promote to admin'}
                        aria-label={member.role === 'admin' ? 'Demote to member' : 'Promote to admin'}
                        onClick={() => void handleRoleToggle(member)}
                      >
                        <Shield className="h-4 w-4 text-lavender" />
                      </Button>
                    )}
                    {canRemove && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Remove member"
                        aria-label="Remove member"
                        onClick={() => void handleRemoveOrLeave(member.user_id, false)}
                      >
                        <UserMinus className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <div className="space-y-4">
          {isAdmin && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Active Invites</CardTitle>
                <CardDescription>Only SHA-256 token hashes are stored.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {invites.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No invitations generated yet.</p>
                ) : (
                  invites.map((inv) => {
                    const expired = new Date(inv.expires_at).getTime() <= Date.now();
                    const exhausted = inv.uses_count >= inv.max_uses;
                    const inactive = Boolean(inv.revoked_at) || expired || exhausted;
                    return (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-secondary/40 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {inv.label || 'Invitation'}
                          </p>
                          <p className="text-muted-foreground">
                            {inv.uses_count}/{inv.max_uses} used ·{' '}
                            {inv.revoked_at ? 'Revoked' : expired ? 'Expired' : exhausted ? 'Used' : 'Active'}
                          </p>
                        </div>
                        {!inactive && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Revoke invite"
                            onClick={() => void handleRevoke(inv.id)}
                          >
                            <Ban className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Circle Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {isOwner ? (
                <Button
                  variant="destructive"
                  size="sm"
                  className="w-full"
                  onClick={() => void handleDeleteCircle()}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete circle
                </Button>
              ) : (
                user && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-destructive hover:text-destructive"
                    onClick={() => void handleRemoveOrLeave(user.id, true)}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Leave circle
                  </Button>
                )
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate invite token</DialogTitle>
            <DialogDescription>
              The raw token is shown once and never stored in plaintext.
            </DialogDescription>
          </DialogHeader>

          {createdToken ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-primary/35 bg-primary/10 p-4">
                <p className="text-xs font-medium text-lavender">One-time reveal token</p>
                <p className="mt-1.5 break-all font-mono text-sm text-foreground">
                  {createdToken.raw_token}
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInviteOpen(false)}>
                  Done
                </Button>
                <Button onClick={() => void handleCopyToken(createdToken.raw_token)}>
                  <Copy className="h-4 w-4" />
                  Copy token
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="inv-label">Label (optional)</Label>
                <Input
                  id="inv-label"
                  placeholder="e.g. For Alex"
                  value={inviteLabel}
                  onChange={(e) => setInviteLabel(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="inv-uses">Max uses</Label>
                  <Input
                    id="inv-uses"
                    type="number"
                    min={1}
                    max={50}
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="inv-hours">Expires (hours)</Label>
                  <Input
                    id="inv-hours"
                    type="number"
                    min={1}
                    max={720}
                    value={inviteHours}
                    onChange={(e) => setInviteHours(Number(e.target.value))}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isCreatingInvite}>
                  {isCreatingInvite && <Loader2 className="h-4 w-4 animate-spin" />}
                  Generate token
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
