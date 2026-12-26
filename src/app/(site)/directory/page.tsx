import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { DirectoryFilters } from '@/components/directory-filters';
import { ProfessionalCard } from '@/components/professional-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/misc';
import { professionLabel } from '@/lib/professions';
import { directoryQuerySchema } from '@/lib/validation';
import { getT } from '@/server/locale';
import { searchDirectory } from '@/server/profiles';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const parse = async (searchParams: Props['searchParams']) => {
  const raw = await searchParams;
  const flat = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  return directoryQuerySchema.parse(flat);
};

type Query = Awaited<ReturnType<typeof parse>>;

/** "Electricians in Cebu" — the same words for the browser title and the page heading. */
const describe = (query: Query) => ({
  who: query.profession ? `${professionLabel(query.profession)}s` : 'Construction professionals',
  where: [query.city, query.province].filter(Boolean).join(', '),
});

/**
 * A page filtered by profession and/or province is a landing page in its own right ("electricians in Cebu") and is
 * its own canonical address, with the parameters in a fixed order. Narrower or free-text variations (search words,
 * city, specialization, intent, a chosen order, later pages) are not indexed and point back to the nearest landing page.
 */
function landing(query: Query) {
  const params = new URLSearchParams();
  if (query.profession) params.set('profession', query.profession);
  if (query.province) params.set('province', query.province);
  const canonical = `/directory${params.toString() ? `?${params}` : ''}`;
  const isLanding = !query.q && !query.specialization && !query.city && !query.intent && !query.sort && query.page === 1;
  return { canonical, isLanding };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = await parse(searchParams);
  const { who, where } = describe(query);
  const { canonical, isLanding } = landing(query);
  return {
    title: `${who}${where ? ` in ${where}` : ' in the Philippines'}`,
    description: `Browse ${who.toLowerCase()}${where ? ` in ${where}` : ' across the Philippines'}. View portfolios and request quotations — no account needed.`,
    alternates: { canonical },
    robots: isLanding ? undefined : { index: false, follow: true },
  };
}

export default async function DirectoryPage({ searchParams }: Props) {
  const query = await parse(searchParams);
  const [{ results, hasMore }, t] = await Promise.all([searchDirectory(query), getT()]);
  const pageHref = (page: number) => {
    const params = new URLSearchParams(Object.entries({ ...query, page: page > 1 ? String(page) : '' }).filter(([, v]) => v) as [string, string][]);
    return `/directory${params.toString() ? `?${params}` : ''}`;
  };

  const { who, where } = describe(query);
  const filtered = !!(query.profession || query.province || query.city);
  const heading = filtered ? `${who}${where ? ` in ${where}` : ''}` : query.q ? `Results for “${query.q}”` : t.directory.title;
  const shown = results.length === 0 ? 'No professionals match this search.' : `Showing ${results.length} professional${results.length === 1 ? '' : 's'}${hasMore || query.page > 1 ? ` on page ${query.page}` : ''}.`;
  const count = `${results.length} professional${results.length === 1 ? '' : 's'}${hasMore || query.page > 1 ? ` · page ${query.page}` : ''}`;

  return (
    <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-5 py-8">
      <div className="grid gap-1">
        {/* A filtered page says what it lists, so the heading matches the search that brought the visitor here. */}
        <h1 className="font-sans text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{heading}</h1>
        <p className="text-muted-foreground">{t.directory.subtitle}</p>
      </div>
      {/* Announced after each search, so a screen-reader user knows the list below has changed. */}
      <p className="sr-only" role="status" aria-live="polite">
        {shown}
      </p>
      <DirectoryFilters
        initial={{ q: query.q ?? '', intent: query.intent ?? '', profession: query.profession ?? '', specialization: query.specialization ?? '', province: query.province ?? '', city: query.city ?? '', sort: query.sort ?? '' }}
        summary={results.length > 0 ? count : ''}
      />
      {results.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title={t.directory.emptyTitle}
          description={t.directory.emptyBody}
          action={
            <Button asChild variant="outline">
              <Link href="/directory">Clear filters</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {results.map((pro, index) => (
            <li key={pro.id} className="stagger" style={{ '--i': index } as React.CSSProperties}>
              <ProfessionalCard pro={pro} layout="grid" />
            </li>
          ))}
        </ul>
      )}
      {(query.page > 1 || hasMore) && (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {query.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={pageHref(query.page - 1)} rel="prev">
                Previous
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">Page {query.page}</span>
          {hasMore ? (
            <Button asChild variant="outline">
              <Link href={pageHref(query.page + 1)} rel="next">
                Next
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
