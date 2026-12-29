import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/contexts/ToastContext';
import { signUpSchema } from '@/lib/schemas';
import { supabase } from '@/lib/supabase';
import { redeemCircleInvite, validateCircleInvite } from '@/services/circles';

export const PENDING_INVITE_KEY = 'circleo_pending_invite_token';

export function SignUpPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [inviteCode, setInviteCode] = React.useState(
    () => sessionStorage.getItem(PENDING_INVITE_KEY) ?? ''
  );
  const [displayName, setDisplayName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsed = signUpSchema.safeParse({ inviteCode, displayName, email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review the form fields.');
      return;
    }

    if (!supabase) {
      setError('Supabase is not configured. Add your credentials to .env.local.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Server-side invite gate: no public registration without a valid token
      const check = await validateCircleInvite(parsed.data.inviteCode);
      if (!check.valid) {
        setError(check.reason ?? 'Invalid or expired invitation token.');
        return;
      }

      sessionStorage.setItem(PENDING_INVITE_KEY, parsed.data.inviteCode.toUpperCase());

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/onboarding`,
          data: {
            display_name: parsed.data.displayName,
          },
        },
      });

      if (signUpError) {
        sessionStorage.removeItem(PENDING_INVITE_KEY);
        setError(signUpError.message);
        return;
      }

      // If session is issued immediately, redeem the invite token right away
      if (data.session) {
        try {
          await redeemCircleInvite(parsed.data.inviteCode);
          sessionStorage.removeItem(PENDING_INVITE_KEY);
        } catch (redeemErr) {
          toast({
            title: 'Account created, invite pending',
            description:
              redeemErr instanceof Error
                ? redeemErr.message
                : 'You can redeem your invite after signing in.',
            variant: 'info',
          });
        }
        toast({
          title: 'Welcome to CIRCLEO',
          description: 'Complete your private profile to finish setup.',
          variant: 'success',
        });
        navigate('/onboarding', { replace: true });
        return;
      }

      setNeedsVerification(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (needsVerification) {
    return (
      <Card className="border-border/80 bg-card/90 backdrop-blur-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <CardTitle className="text-lg">Verify your email</CardTitle>
          <CardDescription>
            We sent a verification link to <span className="text-foreground">{email}</span>. Open
            the link to verify your account, then sign in to finish joining your circle.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button asChild className="w-full bg-gradient-brand text-white">
            <Link to="/sign-in">Go to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/80 bg-card/90 backdrop-blur-md">
      <CardHeader>
        <CardTitle className="text-lg">Create invited account</CardTitle>
        <CardDescription>
          Registration is strictly invite-only. Your token is verified on the server.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="signup-invite">Invitation token</Label>
            <Input
              id="signup-invite"
              type="text"
              autoComplete="off"
              placeholder="CRCL-..."
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="signup-name">Display name</Label>
            <Input
              id="signup-name"
              type="text"
              autoComplete="name"
              placeholder="How your friends know you"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="signup-email">Email</Label>
            <Input
              id="signup-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="signup-password">Password</Label>
            <Input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <Button
            type="submit"
            className="w-full bg-gradient-brand text-white shadow-glow-sm"
            disabled={isSubmitting}
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            Create private account
          </Button>

          <p className="pt-1 text-center text-xs text-muted-foreground">
            Already a member?{' '}
            <Link to="/sign-in" className="font-medium text-lavender hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
