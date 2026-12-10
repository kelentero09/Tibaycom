'use client';

import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/misc';

/** What a visitor sees when a page fails. The reference lets them quote the exact failure to support. */
export function ErrorState({ error, reset, homeHref = '/' }: { error: Error & { digest?: string }; reset: () => void; homeHref?: string }) {
  return (
    <div className="container-page flex flex-1 items-center justify-center py-20">
      <EmptyState
        className="w-full max-w-md border-none"
        icon={<TriangleAlert />}
        titleAs="h1"
        title="Something went wrong"
        description={`This page could not be loaded. Please try again.${error.digest ? ` If it keeps happening, tell us this reference: ${error.digest}` : ''}`}
        action={
          <div className="flex gap-2">
            <Button onClick={reset}>Try again</Button>
            <Button asChild variant="outline">
              <Link href={homeHref}>Go back</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
