import * as React from 'react';
import { ImagePlus, Lock, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/contexts/ToastContext';

interface CreatePostDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCircleName?: string;
}

export function CreatePostDialog({
  open,
  onOpenChange,
  defaultCircleName,
}: CreatePostDialogProps) {
  const { toast } = useToast();
  const [content, setContent] = React.useState('');
  const [circle, setCircle] = React.useState(defaultCircleName ?? '');
  const [imageLabel, setImageLabel] = React.useState('');

  React.useEffect(() => {
    if (defaultCircleName) setCircle(defaultCircleName);
  }, [defaultCircleName]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!content.trim()) {
      toast({
        title: 'Write something first',
        description: 'Add a note or memory caption before sharing with your circle.',
        variant: 'error',
      });
      return;
    }

    toast({
      title: 'Backend table not connected yet',
      description:
        'Connect the `posts` table and Storage bucket in Supabase to publish posts to your circle.',
      variant: 'info',
    });
    setContent('');
    setImageLabel('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share a moment</DialogTitle>
          <DialogDescription>
            Visible only to members of the private circle you select.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="post-circle">Target circle</Label>
            <Input
              id="post-circle"
              placeholder="Select or enter a circle name"
              value={circle}
              onChange={(e) => setCircle(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="post-content">Caption</Label>
            <Textarea
              id="post-content"
              placeholder="What do you want to remember or share with your friends?"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-secondary/40 px-3 py-2.5">
            <label
              htmlFor="post-media"
              className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground transition-colors hover:text-lavender"
            >
              <ImagePlus className="h-4 w-4 text-lavender" />
              <span>{imageLabel || 'Attach photo or media'}</span>
              <input
                id="post-media"
                type="file"
                accept="image/*,video/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setImageLabel(file ? file.name : '');
                }}
              />
            </label>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Lock className="h-3 w-3 text-lavender" />
              Private only
            </span>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <Send className="h-3.5 w-3.5" />
              Share to circle
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
