import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, KeyRound, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { inviteCodeSchema } from '@/lib/schemas';
import { PENDING_INVITE_KEY } from '@/pages/SignUpPage';
import { redeemCircleInvite, validateCircleInvite } from '@/services/circles';

export function InvitePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [token, setToken] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsed = inviteCodeSchema.safeParse(token);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid invitation token.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (user) {
        const circleId = await redeemCircleInvite(parsed.data);
        sessionStorage.removeItem(PENDING_INVITE_KEY);
        toast({ title: 'Invitation accepted', description: 'Welcome to your new circle.', variant: 'success' });
        navigate(`/circles/${circleId}`, { replace: true });
        return;
      }

      const check = await validateCircleInvite(parsed.data);
      if (!check.valid) {
        setError(check.reason ?? 'Invalid or expired invitation token.');
        return;
      }

      sessionStorage.setItem(PENDING_INVITE_KEY, parsed.data.toUpperCase());
      toast({
        title: 'Invitation verified',
        description: 'Create your account or sign in to join the circle.',
        variant: 'success',
      });
      navigate('/sign-up');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify invitation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="border-border/80 bg-card/90 backdrop-blur-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <KeyRound className="h-4 w-4 text-lavender" />
          Accept invitation
        </CardTitle>
        <CardDescription>
          Enter the secure invitation token shared by a circle owner or admin.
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
            <Label htmlFor="invite-code">Invitation token</Label>
            <Input
              id="invite-code"
              type="text"
              autoComplete="off"
              placeholder="CRCL-..."
              value={token}
              onChange={(e) => setToken(e.target.value)}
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
            {user ? 'Join circle' : 'Verify invitation'}
          </Button>

          <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
            <Link to="/sign-in" className="font-medium text-lavender hover:underline">
              Already a member?
            </Link>
            <Link to="/welcome" className="hover:text-foreground">
              About CIRCLEO
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
