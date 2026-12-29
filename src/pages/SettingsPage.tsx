import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Ban,
  Download,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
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
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  blockUserByUsername,
  deleteMyAccount,
  exportMyData,
  listBlockedUsers,
  signOutAllSessions,
  unblockUser,
  type BlockedUserItem,
} from '@/services/account';
import { resendVerificationEmail, updateMyProfile } from '@/services/auth';
import { listMyCircles, removeOrLeaveCircle, type CircleRow } from '@/services/circles';

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { toast } = useToast();

  const [updatingKey, setUpdatingKey] = React.useState<string | null>(null);
  const [blocked, setBlocked] = React.useState<BlockedUserItem[]>([]);
  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [blockUsername, setBlockUsername] = React.useState('');
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState('');

  const allowDms = profile?.allow_direct_messages ?? true;
  const showPresence = profile?.share_presence ?? false;
  const emailAlerts = profile?.email_notifications ?? true;
  const isVerified = Boolean(user?.email_confirmed_at);

  const loadSafety = React.useCallback(async () => {
    try {
      const [bRows, cRows] = await Promise.all([listBlockedUsers(), listMyCircles()]);
      setBlocked(bRows);
      setCircles(cRows);
    } catch {
      // handled gracefully
    }
  }, []);

  React.useEffect(() => {
    void loadSafety();
  }, [loadSafety]);

  const handleToggle = async (
    key: 'allow_direct_messages' | 'share_presence' | 'email_notifications',
    label: string,
    next: boolean
  ) => {
    if (!user) return;
    setUpdatingKey(key);
    try {
      await updateMyProfile(user.id, { [key]: next });
      await refreshProfile();
      toast({ title: `${label} updated`, variant: 'success' });
    } catch (err) {
      toast({
        title: 'Could not update setting',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setUpdatingKey(null);
    }
  };

  const handleBlock = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!blockUsername.trim()) return;
    try {
      await blockUserByUsername(blockUsername);
      setBlockUsername('');
      toast({ title: 'User blocked', variant: 'info' });
      await loadSafety();
    } catch (err) {
      toast({
        title: 'Could not block user',
        description: err instanceof Error ? err.message : 'Check the exact username.',
        variant: 'error',
      });
    }
  };

  const handleUnblock = async (id: string) => {
    try {
      await unblockUser(id);
      setBlocked((prev) => prev.filter((b) => b.id !== id));
      toast({ title: 'User unblocked', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not unblock user',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleLeaveCircle = async (circleId: string) => {
    if (!user) return;
    try {
      await removeOrLeaveCircle(circleId, user.id);
      setCircles((prev) => prev.filter((c) => c.id !== circleId));
      toast({ title: 'Left circle', variant: 'info' });
    } catch (err) {
      toast({
        title: 'Could not leave circle',
        description: err instanceof Error ? err.message : 'Owners must delete the circle instead.',
        variant: 'error',
      });
    }
  };

  const handleExport = async () => {
    try {
      const bundle = await exportMyData();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `circleo-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: 'Data export downloaded', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleSignOutAll = async () => {
    try {
      await signOutAllSessions();
      toast({ title: 'Signed out of all sessions', variant: 'info' });
      navigate('/welcome', { replace: true });
    } catch (err) {
      toast({
        title: 'Could not sign out sessions',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== 'DELETE') return;
    try {
      await deleteMyAccount();
      toast({ title: 'Account deleted', variant: 'info' });
      navigate('/welcome', { replace: true });
    } catch (err) {
      toast({
        title: 'Could not delete account',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Privacy & Security"
        description="Privacy controls, blocked users, active sessions, data export, and account removal."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-lavender" />
            Privacy & Notification Preferences
          </CardTitle>
          <CardDescription>
            Public profile visibility does not exist in CIRCLEO. Access is permanently invite-only.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">Network access</p>
              <p className="text-xs text-muted-foreground">Always restricted to invited members.</p>
            </div>
            <Badge variant="default">
              <Lock className="h-3 w-3" />
              Invite-only
            </Badge>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">Direct messages</p>
              <p className="text-xs text-muted-foreground">
                Allow accepted friends to start direct conversations.
              </p>
            </div>
            <Switch
              checked={allowDms}
              disabled={updatingKey === 'allow_direct_messages'}
              onCheckedChange={(v) => void handleToggle('allow_direct_messages', 'Direct messages', v)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">Online presence</p>
              <p className="text-xs text-muted-foreground">
                Show your active indicator inside shared circles.
              </p>
            </div>
            <Switch
              checked={showPresence}
              disabled={updatingKey === 'share_presence'}
              onCheckedChange={(v) => void handleToggle('share_presence', 'Online presence', v)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">Email notifications</p>
              <p className="text-xs text-muted-foreground">
                Receive alerts for invites and unlocked capsules.
              </p>
            </div>
            <Switch
              checked={emailAlerts}
              disabled={updatingKey === 'email_notifications'}
              onCheckedChange={(v) => void handleToggle('email_notifications', 'Email notifications', v)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-lavender" />
            Security & Sessions
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-medium text-foreground">Email verification</p>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={isVerified ? 'default' : 'secondary'}>
                {isVerified ? 'Verified' : 'Pending'}
              </Badge>
              {!isVerified && user?.email && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void resendVerificationEmail(user.email!).then(() =>
                      toast({ title: 'Verification email sent', variant: 'success' })
                    )
                  }
                >
                  Resend
                </Button>
              )}
            </div>
          </div>
          <Separator />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/reset-password">Change password</Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleSignOutAll()}>
              Sign out all devices
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void signOut().then(() => navigate('/welcome', { replace: true }))}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Ban className="h-4 w-4 text-lavender" />
            Blocked Users
          </CardTitle>
          <CardDescription>
            Block by exact username. Blocking removes any existing friendship.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={(e) => void handleBlock(e)} className="flex gap-2">
            <Input
              placeholder="Exact username"
              value={blockUsername}
              onChange={(e) => setBlockUsername(e.target.value)}
            />
            <Button type="submit" variant="outline">
              Block
            </Button>
          </form>
          {blocked.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between rounded-lg border border-border/70 bg-secondary/40 px-3 py-2 text-xs"
            >
              <span>
                {b.display_name} {b.username && <span className="text-muted-foreground">@{b.username}</span>}
              </span>
              <Button size="sm" variant="ghost" onClick={() => void handleUnblock(b.id)}>
                Unblock
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {circles.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Manage Circles</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {circles.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-lg border border-border/70 bg-secondary/40 px-3 py-2 text-sm"
              >
                <span>{c.name}</span>
                <Button size="sm" variant="ghost" onClick={() => void handleLeaveCircle(c.id)}>
                  Leave
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="border-destructive/35">
        <CardHeader>
          <CardTitle className="text-base">Data Export & Danger Zone</CardTitle>
          <CardDescription>
            Download a copy of your data or permanently delete your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleExport()}>
            <Download className="h-3.5 w-3.5" />
            Export my data (JSON)
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete account
          </Button>
        </CardContent>
      </Card>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete account permanently?</DialogTitle>
            <DialogDescription>
              This cannot be undone. Type <strong className="text-foreground">DELETE</strong> below
              to confirm permanent removal of your account and owned data.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="del-confirm">Confirmation</Label>
            <Input
              id="del-confirm"
              placeholder="DELETE"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteConfirm !== 'DELETE'}
              onClick={() => void handleDeleteAccount()}
            >
              Permanently delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
