import Link from 'next/link';
import { MapPin, Sparkles } from 'lucide-react';
import { INTENT_INFO } from '@/lib/community';
import { professionLabel } from '@/lib/professions';
import type { DirectoryCard } from '@/server/profiles';
import { imageUrl } from '@/server/storage';
import { RatingBadge } from './reviews/stars';
import { Badge } from './ui/misc';

/** `headingLevel` follows the page: a card directly under the page title is an h2, one inside a titled section an h3. */
export function ProfessionalCard({ pro, headingLevel: Heading = 'h2' }: { pro: DirectoryCard; headingLevel?: 'h2' | 'h3' }) {
  const image = imageUrl(pro.avatarKey ?? pro.logoKey);
  return (
    <Link href={`/p/${pro.username}`} className="card-interactive flex h-full gap-4 rounded-xl border bg-background p-4">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted font-display text-2xl font-semibold text-muted-foreground">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image ? <img src={image} alt="" loading="lazy" decoding="async" data-fade className="size-full object-cover" /> : pro.businessName[0]?.toUpperCase()}
      </div>
      <div className="grid min-w-0 grid-cols-1 content-start gap-1.5">
        {/* The name gets its own line so long business names are not cut off by the rating and badge. */}
        <Heading className="line-clamp-2 font-sans text-base font-semibold leading-snug tracking-normal">{pro.businessName}</Heading>
        {(pro.rating || pro.isPremium) && (
          <div className="flex flex-wrap items-center gap-2">
            {pro.rating && <RatingBadge average={pro.rating.average} count={pro.rating.count} />}
            {pro.isPremium && (
              <Badge variant="warning" className="shrink-0">
                <Sparkles className="size-3" aria-hidden /> Featured
              </Badge>
            )}
          </div>
        )}
        {pro.intent !== 'seeking_clients' && <p className="text-xs font-medium text-primary">{INTENT_INFO[pro.intent].short}</p>}
        <div className="flex flex-wrap gap-1.5">
          {pro.professions.slice(0, 2).map((slug) => (
            <Badge key={slug} variant="accent">
              {professionLabel(slug)}
            </Badge>
          ))}
          {pro.professions.length > 2 && <Badge variant="outline">+{pro.professions.length - 2}</Badge>}
        </div>
        <p className="inline-flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{[pro.city, pro.province].filter(Boolean).join(', ') || 'Philippines'}</span>
        </p>
        {pro.bio && <p className="line-clamp-2 text-sm text-muted-foreground">{pro.bio}</p>}
      </div>
    </Link>
  );
}
