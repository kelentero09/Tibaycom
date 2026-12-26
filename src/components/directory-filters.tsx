'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ListFilter, MapPin, Search, X } from 'lucide-react';
import { DIRECTORY_INTENTS, INTENT_INFO } from '@/lib/vocabulary';
import { ALL_SPECIALIZATIONS, PROFESSIONS, specializationsFor } from '@/lib/professions';
import { cn } from '@/lib/utils';
import { LocationFields } from './location-fields';
import { Button } from './ui/button';
import { Select } from './ui/form';

type Filters = { q: string; intent: string; profession: string; specialization: string; province: string; city: string; sort: string };

const EMPTY: Filters = { q: '', intent: '', profession: '', specialization: '', province: '', city: '', sort: '' };
const SORTS: { value: string; label: string }[] = [
  { value: 'rating_high', label: 'Highest rated' },
  { value: 'rating_low', label: 'Lowest rated' },
  { value: 'reviews', label: 'Most reviews' },
  { value: 'name_az', label: 'Name A to Z' },
  { value: 'name_za', label: 'Name Z to A' },
];
/** A filter drawn as a small pill; it gets a dark outline once it is narrowing the results. */
const pill = (active: boolean) => cn('h-9 w-auto max-w-56 rounded-full pl-3.5 pr-9 text-sm sm:text-sm', active && 'border-primary font-semibold ring-1 ring-primary');

/** `summary` is the result count ("12 professionals"), shown at the end of the filter row. */
export function DirectoryFilters({ initial, summary }: { initial: Filters; summary: string }) {
  const router = useRouter();
  const [filters, setFilters] = useState(initial);
  // The form stays mounted across searches (so the focused control keeps focus); when the address changes by other
  // means — Back, a profession link — the fields follow it.
  const initialKey = JSON.stringify(initial);
  const [syncedKey, setSyncedKey] = useState(initialKey);
  if (syncedKey !== initialKey) {
    setSyncedKey(initialKey);
    setFilters(initial);
  }
  const anyActive = Object.values(filters).some(Boolean);
  const [pending, startTransition] = useTransition();

  const apply = (next: Filters) => {
    const params = new URLSearchParams(Object.entries(next).filter(([, value]) => value));
    // replace + no scroll: refining a search is one step in history, and the page does not jump back to the top.
    startTransition(() => router.replace(`/directory${params.toString() ? `?${params}` : ''}`, { scroll: false }));
  };
  const update = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    apply(next);
  };
  const specs = filters.profession ? specializationsFor([filters.profession]) : ALL_SPECIALIZATIONS;

  return (
    <form
      role="search"
      aria-label="Search professionals"
      aria-busy={pending || undefined}
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply(filters);
      }}
    >
      {/* One bar: what, where, go. */}
      <div className="flex flex-col rounded-xl border border-input bg-background shadow-card md:flex-row md:items-center">
        <div className="relative min-w-0 md:flex-[1.3]">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            id="f-q"
            type="search"
            enterKeyHint="search"
            aria-label="What do you need? Service, trade or name"
            placeholder="What do you need? e.g. roof repair, electrician"
            className="h-12 w-full rounded-xl bg-transparent pl-11 pr-3 text-base placeholder:text-muted-foreground sm:text-sm"
            value={filters.q}
            maxLength={60}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
        </div>
        <div className="relative min-w-0 border-t md:flex-1 md:border-l md:border-t-0">
          <MapPin className="pointer-events-none absolute left-4 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <LocationFields searchable bare optional idPrefix="f" label="Where? City, municipality or province" inputClassName="h-12 rounded-xl border-0 bg-transparent pl-11" province={filters.province} city={filters.city} onChange={(v) => update(v)} />
        </div>
        <div className="p-1.5 max-md:border-t">
          <Button type="submit" loading={pending} className="h-10 w-full md:w-auto">
            <Search aria-hidden /> Search
          </Button>
        </div>
      </div>

      {/* One row: the narrowing filters on the left, the result count on the right. */}
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Profession" className={pill(!!filters.profession)} value={filters.profession} onChange={(e) => update({ profession: e.target.value, specialization: '' })}>
          <option value="">Profession</option>
          {PROFESSIONS.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.label}
            </option>
          ))}
        </Select>
        <Select aria-label="Specialization" className={pill(!!filters.specialization)} value={filters.specialization} onChange={(e) => update({ specialization: e.target.value })}>
          <option value="">Specialization</option>
          {specs.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select aria-label="Looking for" className={pill(!!filters.intent)} value={filters.intent} onChange={(e) => update({ intent: e.target.value })}>
          <option value="">Availability</option>
          {DIRECTORY_INTENTS.map((i) => (
            <option key={i} value={i}>
              {INTENT_INFO[i].short}
            </option>
          ))}
        </Select>
        {anyActive && (
          <Button variant="ghost" size="sm" onClick={() => update(EMPTY)}>
            <X aria-hidden /> Clear all
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
          {summary && (
            <p className="text-sm text-muted-foreground" aria-hidden>
              {summary}
            </p>
          )}
          <div className="relative">
            <ListFilter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" aria-hidden />
            <Select aria-label="Sort results" className={cn(pill(!!filters.sort), 'pl-9')} value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
              <option value="">Recommended</option>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
    </form>
  );
}
