import { Skeleton } from '@/components/ui/misc';

type Variant = 'feed' | 'list' | 'cards' | 'split';

const blocks: Record<Variant, React.ReactNode> = {
  // A column of posts.
  feed: (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-44" />
      ))}
    </div>
  ),
  // Rows: quotations, sent requests.
  list: (
    <div className="grid gap-3">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-16" />
      ))}
    </div>
  ),
  // A few panels: account pages, pricing.
  cards: (
    <div className="grid gap-4 sm:grid-cols-2">
      <Skeleton className="h-56" />
      <Skeleton className="h-56" />
    </div>
  ),
  // The inbox: conversation list beside the open conversation.
  split: <Skeleton className="h-[calc(100dvh-13rem)] min-h-[30rem] rounded-2xl" />,
};

/**
 * Shown the moment a link is tapped, while the server prepares the page. Every page is rendered on request, so
 * without this a tap on a slow connection leaves the old page frozen with no sign that anything is happening.
 *
 * Deliberately NOT used for profile, project and post pages: once a loading state has been sent the response is
 * already "200 OK", so a profile that does not exist could no longer answer with a real 404.
 */
export function PageSkeleton({ variant }: { variant: Variant }) {
  return (
    <div className="container-page grid gap-6 py-8" role="status" aria-label="Loading">
      <div className="grid gap-2">
        <Skeleton className="h-9 w-56 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {blocks[variant]}
    </div>
  );
}
