import * as React from 'react';
import { Link } from 'react-router-dom';
import { Camera, Loader2, Lock, Save, Settings } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getAvatarUrl, uploadAvatar } from '@/services/account';
import { updateMyProfile } from '@/services/auth';

export function ProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = React.useState(profile?.display_name ?? '');
  const [username, setUsername] = React.useState(profile?.username ?? '');
  const [bio, setBio] = React.useState(profile?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);

  React.useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
      setUsername(profile.username ?? '');
      setBio(profile.bio ?? '');
      void getAvatarUrl(profile.avatar_path).then(setAvatarUrl);
    }
  }, [profile]);

  const initials = (profile?.display_name || user?.email || 'ME').slice(0, 2).toUpperCase();

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setIsUploading(true);
    try {
      const signed = await uploadAvatar(user.id, file);
      setAvatarUrl(signed);
      await refreshProfile();
      toast({ title: 'Profile picture updated', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    if (displayName.trim().length < 2) {
      toast({ title: 'Display name must be at least 2 characters', variant: 'error' });
      return;
    }

    setIsSaving(true);
    try {
      await updateMyProfile(user.id, {
        display_name: displayName.trim(),
        username: username.trim() ? username.trim().toLowerCase() : null,
        bio: bio.trim() || null,
      });
      await refreshProfile();
      toast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Could not update profile',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description="Visible strictly to friends and members of shared circles."
        actions={
          <Button variant="outline" asChild>
            <Link to="/settings">
              <Settings className="h-4 w-4" />
              Privacy & Security
            </Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar className="h-16 w-16 border-primary/40">
                {avatarUrl && <AvatarImage src={avatarUrl} alt="Profile picture" />}
                <AvatarFallback className="text-lg">{initials}</AvatarFallback>
              </Avatar>
              <label
                htmlFor="avatar-upload"
                aria-label="Change profile picture"
                className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-border bg-primary text-white shadow-glow-sm transition-transform hover:scale-105"
              >
                {isUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
                <input
                  id="avatar-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleAvatarChange(e)}
                />
              </label>
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-semibold text-foreground">
                {profile?.display_name || user?.email}
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {profile?.username ? `@${profile.username}` : 'No username set'}
              </p>
            </div>
          </div>
          <Badge variant="default" className="w-fit">
            <Lock className="h-3 w-3" />
            Private only
          </Badge>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Edit profile</CardTitle>
          <CardDescription>
            There is no public profile URL or visibility toggle. Only friends and shared circles can
            see your profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prof-name">Display name</Label>
                <Input
                  id="prof-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prof-username">Username</Label>
                <Input
                  id="prof-username"
                  placeholder="letters, numbers, _"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prof-bio">Bio</Label>
              <Textarea
                id="prof-bio"
                rows={3}
                placeholder="Write a short note for your circle..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={isSaving} className="bg-gradient-brand text-white">
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save changes
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
