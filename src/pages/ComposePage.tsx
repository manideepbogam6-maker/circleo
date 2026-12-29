import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, Lock, Send } from 'lucide-react';
import { IntegrationNote } from '@/components/common/IntegrationNote';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/contexts/ToastContext';

export function ComposePage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [circle, setCircle] = React.useState('');
  const [content, setContent] = React.useState('');
  const [fileName, setFileName] = React.useState('');

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!content.trim()) {
      toast({ title: 'Add a caption before posting', variant: 'error' });
      return;
    }
    toast({
      title: 'Backend table not connected yet',
      description: 'Connect the `posts` table in Supabase to publish moments to your circle.',
      variant: 'info',
    });
    setContent('');
    setFileName('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create post"
        description="Share a private note, reflection, or photo with a selected circle."
      />

      <IntegrationNote message="Dedicated post creation interface ready for Supabase `posts` and Storage upload integration." />

      <Card className="max-w-2xl">
        <CardContent className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="compose-circle">Circle</Label>
              <Input
                id="compose-circle"
                placeholder="Choose a circle"
                value={circle}
                onChange={(e) => setCircle(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="compose-content">Your moment</Label>
              <Textarea
                id="compose-content"
                placeholder="Write something for your friends..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={6}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-3">
              <label
                htmlFor="compose-media"
                className="flex cursor-pointer items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-lavender"
              >
                <ImagePlus className="h-4 w-4 text-lavender" />
                <span>{fileName || 'Attach photo or video'}</span>
                <input
                  id="compose-media"
                  type="file"
                  accept="image/*,video/*"
                  className="sr-only"
                  onChange={(e) => setFileName(e.target.files?.[0]?.name ?? '')}
                />
              </label>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5 text-lavender" />
                Circle members only
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-gradient-brand text-white shadow-glow-sm">
                <Send className="h-4 w-4" />
                Publish
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
