'use client';

import { ErrorState } from '@/components/error-state';

/** Fallback for failures outside the site and admin layouts (each of those has its own boundary that keeps its navigation). */
export default function ErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex flex-1">
      <ErrorState {...props} />
    </main>
  );
}
