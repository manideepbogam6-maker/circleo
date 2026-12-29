import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Loader2, Lock, Sparkles, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { updateMyProfile } from '@/services/auth';
import { cn } from '@/lib/utils';

const steps = [
  { id: 0, title: 'Identity', icon: User },
  { id: 1, title: 'Privacy', icon: Lock },
  { id: 2, title: 'Ready', icon: Sparkles },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [step, setStep] = React.useState(0);
  const [displayName, setDisplayName] = React.useState(profile?.display_name ?? '');
  const [username, setUsername] = React.useState(profile?.username ?? '');
  const [bio, setBio] = React.useState(profile?.bio ?? '');
  const [allowDirectMessages, setAllowDirectMessages] = React.useState(
    profile?.allow_direct_messages ?? true
  );
  const [sharePresence, setSharePresence] = React.useState(profile?.share_presence ?? false);
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    if (profile) {
      setDisplayName((prev) => prev || profile.display_name);
      setUsername((prev) => prev || profile.username || '');
      setBio((prev) => prev || profile.bio || '');
    }
  }, [profile]);

  const handleFinish = async () => {
    if (!user) {
      navigate('/sign-in', { replace: true });
      return;
    }

    if (displayName.trim().length < 2) {
      setStep(0);
      toast({ title: 'Enter a display name (2+ characters)', variant: 'error' });
      return;
    }

    setIsSaving(true);
    try {
      await updateMyProfile(user.id, {
        display_name: displayName.trim(),
        username: username.trim() ? username.trim().toLowerCase() : null,
        bio: bio.trim() || null,
        allow_direct_messages: allowDirectMessages,
        share_presence: sharePresence,
        onboarding_completed: true,
      });
      await refreshProfile();
      toast({ title: 'Profile saved', variant: 'success' });
      navigate('/', { replace: true });
    } catch (err) {
      toast({
        title: 'Could not save profile',
        description: err instanceof Error ? err.message : 'Check username format and try again.',
        variant: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="border-border/80 bg-card/90 backdrop-blur-md">
      <CardHeader>
        <div className="mb-3 flex items-center gap-2">
          {steps.map((item) => {
            const active = item.id === step;
            const done = item.id < step;
            return (
              <div
                key={item.id}
                className={cn(
                  'flex flex-1 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  active
                    ? 'border-primary/40 bg-primary/15 text-lavender'
                    : done
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-border bg-secondary/40 text-muted-foreground'
                )}
              >
                {done ? <Check className="h-3 w-3" /> : <item.icon className="h-3 w-3" />}
                <span className="truncate">{item.title}</span>
              </div>
            );
          })}
        </div>
        <CardTitle className="text-lg">
          {step === 0 && 'Set up your private profile'}
          {step === 1 && 'Choose your privacy defaults'}
          {step === 2 && 'Welcome to your circle'}
        </CardTitle>
        <CardDescription>
          {step === 0 && 'Only friends inside your shared circles can see this information.'}
          {step === 1 && 'You can change these settings anytime in Privacy & Security.'}
          {step === 2 && 'Your private space is ready. Save to enter CIRCLEO.'}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {step === 0 && (
          <>
            <div className="space-y-2">
              <Label htmlFor="onb-name">Display name</Label>
              <Input
                id="onb-name"
                placeholder="Your name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="onb-username">Username (for exact friend requests)</Label>
              <Input
                id="onb-username"
                placeholder="e.g. alex_m"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                3–30 letters, numbers, or underscores. Never listed in a public directory.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="onb-bio">Short bio (optional)</Label>
              <Textarea
                id="onb-bio"
                placeholder="A quick note for your friends..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
              />
            </div>
          </>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-secondary/45 p-3.5">
              <div>
                <p className="text-sm font-medium text-foreground">Direct messages</p>
                <p className="text-xs text-muted-foreground">
                  Allow members of your circles to message you privately.
                </p>
              </div>
              <Switch checked={allowDirectMessages} onCheckedChange={setAllowDirectMessages} />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-secondary/45 p-3.5">
              <div>
                <p className="text-sm font-medium text-foreground">Online presence</p>
                <p className="text-xs text-muted-foreground">
                  Show when you are active inside your private circles.
                </p>
              </div>
              <Switch checked={sharePresence} onCheckedChange={setSharePresence} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="rounded-xl border border-primary/25 bg-primary/10 p-4 text-center">
            <Sparkles className="mx-auto mb-2 h-6 w-6 text-lavender" />
            <p className="text-sm font-medium text-foreground">You are all set</p>
            <p className="mt-1 text-xs text-muted-foreground">
              No public feed. No stranger requests. Just your people and shared memories.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0 || isSaving}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          {step < 2 ? (
            <Button
              type="button"
              onClick={() => setStep((s) => Math.min(2, s + 1))}
              className="bg-gradient-brand text-white"
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => void handleFinish()}
              disabled={isSaving}
              className="bg-gradient-brand text-white"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save & enter CIRCLEO
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
