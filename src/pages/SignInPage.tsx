import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/contexts/ToastContext';
import { signInSchema } from '@/lib/schemas';
import { supabase } from '@/lib/supabase';
import { PENDING_INVITE_KEY } from '@/pages/SignUpPage';
import { redeemCircleInvite } from '@/services/circles';

export function SignInPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your credentials.');
      return;
    }

    if (!supabase) {
      setError('Supabase is not configured. Add your environment variables to .env.local.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (authError) {
        setError(authError.message);
        return;
      }

      const pendingToken = sessionStorage.getItem(PENDING_INVITE_KEY);
      if (pendingToken) {
        try {
          const circleId = await redeemCircleInvite(pendingToken);
          sessionStorage.removeItem(PENDING_INVITE_KEY);
          toast({ title: 'Joined circle via invite', variant: 'success' });
          navigate(`/circles/${circleId}`, { replace: true });
          return;
        } catch (redeemErr) {
          sessionStorage.removeItem(PENDING_INVITE_KEY);
          toast({
            title: 'Invite could not be redeemed',
            description:
              redeemErr instanceof Error
                ? redeemErr.message
                : 'Please ask a circle admin for a fresh invite link.',
            variant: 'error',
          });
        }
      }

      toast({ title: 'Welcome back', variant: 'success' });
      navigate('/', { replace: true });
    } catch {
      setError('Unable to reach authentication service. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="border-border/80 bg-card/90 backdrop-blur-md">
      <CardHeader>
        <CardTitle className="text-lg">Sign in</CardTitle>
        <CardDescription>Access your private circle with your email and password.</CardDescription>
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
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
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
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-lavender hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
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
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </Button>

          <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
            <Link to="/invite" className="font-medium text-lavender hover:underline">
              Redeem invite
            </Link>
            <Link to="/sign-up" className="font-medium text-lavender hover:underline">
              Have a token? Sign up
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
