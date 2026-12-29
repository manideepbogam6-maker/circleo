import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="w-full max-w-md">
        <EmptyState
          icon={Compass}
          title="Page not found"
          description="The page you requested does not exist or is not available inside your circle."
          action={
            <Button asChild>
              <Link to="/">Return home</Link>
            </Button>
          }
        />
      </div>
    </div>
  );
}
