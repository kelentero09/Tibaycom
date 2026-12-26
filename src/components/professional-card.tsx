import Link from 'next/link';
import { Award, BadgeCheck, MapPin, Sparkles } from 'lucide-react';
import { INTENT_INFO } from '@/lib/vocabulary';
import { professionLabel } from '@/lib/professions';
import type { DirectoryCard } from '@/server/profiles';
import { imageUrl } from '@/server/storage';
import { RatingBadge } from './reviews/stars';
import { Badge } from './ui/misc';

/**
 * `headingLevel` follows the page: a card directly under the page title is an h2, one inside a titled section an h3.
 * `layout="grid"` (directory results) is the compact card: the profile photo on top and the essentials under it,
 * sized to sit two across on a phone and three across on a desktop.
 */
export function ProfessionalCard({ pro, headingLevel: Heading = 'h2', layout = 'stack' }: { pro: DirectoryCard; headingLevel?: 'h2' | 'h3'; layout?: 'stack' | 'grid' }) {
  const image = imageUrl(pro.avatarKey ?? pro.logoKey);
  const photos = pro.photoKeys.map((key) => imageUrl(key)!);
  const place = [pro.city, pro.province].filter(Boolean).join(', ') || 'Philippines';
  if (layout === 'grid')
    return (
      <Link href={`/p/${pro.username}`} className={`card-interactive flex h-full flex-col overflow-hidden rounded-xl border bg-background ${pro.isPremium ? 'border-warning/40' : ''}`}>
        <div className="relative flex aspect-[4/3] items-center justify-center bg-muted font-display text-4xl font-semibold text-muted-foreground sm:aspect-[16/10]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image ? <img src={image} alt="" loading="lazy" decoding="async" data-fade className="absolute inset-0 size-full object-cover" /> : pro.businessName[0]?.toUpperCase()}
          {pro.isPremium && (
            <Badge variant="warning" className="absolute left-2 top-2 shadow-card">
              <Sparkles className="size-3" aria-hidden /> Featured
            </Badge>
          )}
        </div>
        <div className="grid min-w-0 grid-cols-1 content-start gap-1.5 p-3 sm:p-4">
          <Heading className="line-clamp-2 font-sans text-sm font-semibold leading-snug tracking-normal sm:text-base">{pro.businessName}</Heading>
          {pro.rating && <RatingBadge average={pro.rating.average} count={pro.rating.count} />}
          {pro.professions.length > 0 && (
            <p className="truncate text-xs font-medium text-accent sm:text-sm">
              {professionLabel(pro.professions[0]!)}
              {pro.professions.length > 1 && ` +${pro.professions.length - 1}`}
            </p>
          )}
          <p className="flex items-center gap-1 text-xs text-muted-foreground sm:text-sm">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{place}</span>
          </p>
          {(pro.licenseVerified || pro.foundingBuilder || pro.intent !== 'seeking_clients') && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {pro.licenseVerified && (
                <li className="inline-flex items-center gap-1 font-medium text-success">
                  <BadgeCheck className="size-3.5" aria-hidden /> Verified licence
                </li>
              )}
              {pro.foundingBuilder && (
                <li className="inline-flex items-center gap-1 text-muted-foreground">
                  <Award className="size-3.5" aria-hidden /> Founding Builder
                </li>
              )}
              {pro.intent !== 'seeking_clients' && <li className="font-medium text-primary">{INTENT_INFO[pro.intent].short}</li>}
            </ul>
          )}
          {pro.bio && <p className="line-clamp-2 text-sm text-muted-foreground max-sm:hidden">{pro.bio}</p>}
        </div>
      </Link>
    );
  return (
    <Link href={`/p/${pro.username}`} className={`card-interactive flex h-full flex-col overflow-hidden rounded-xl border bg-background ${pro.isPremium ? 'border-warning/40' : ''}`}>
      {/* The work itself: one photo of the newest project, or the newest three on a Featured page. */}
      {photos.length > 0 && (
        <div className={`grid gap-0.5 bg-muted ${photos.length > 1 ? 'grid-cols-[2fr_1fr]' : ''}`} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos[0]} alt="" loading="lazy" decoding="async" data-fade className={`w-full object-cover ${photos.length > 1 ? 'row-span-2 h-40' : 'h-36'}`} />
          {photos.slice(1).map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" loading="lazy" decoding="async" data-fade className={`w-full object-cover ${photos.length === 2 ? 'row-span-2 h-40' : 'h-[calc(5rem-1px)]'}`} />
          ))}
        </div>
      )}
      <div className="flex min-w-0 flex-1 gap-4 p-4">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted font-display text-2xl font-semibold text-muted-foreground">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image ? <img src={image} alt="" loading="lazy" decoding="async" data-fade className="size-full object-cover" /> : pro.businessName[0]?.toUpperCase()}
        </div>
        <div className="grid min-w-0 grid-cols-1 content-start gap-1.5">
          {/* The name gets its own line so long business names are not cut off by the rating and badge. */}
          <Heading className="line-clamp-2 font-sans text-base font-semibold leading-snug tracking-normal">{pro.businessName}</Heading>
          {(pro.rating || pro.isPremium || pro.licenseVerified || pro.foundingBuilder) && (
            <div className="flex flex-wrap items-center gap-2">
              {pro.rating && <RatingBadge average={pro.rating.average} count={pro.rating.count} />}
              {pro.isPremium && (
                <Badge variant="warning" className="shrink-0">
                  <Sparkles className="size-3" aria-hidden /> Featured
                </Badge>
              )}
              {pro.licenseVerified && (
                <Badge variant="success" className="shrink-0">
                  <BadgeCheck className="size-3" aria-hidden /> Verified licence
                </Badge>
              )}
              {pro.foundingBuilder && (
                <Badge variant="outline" className="shrink-0 text-foreground">
                  <Award className="size-3" aria-hidden /> Founding Builder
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
            <span className="truncate">{place}</span>
          </p>
          {pro.bio && <p className="line-clamp-2 text-sm text-muted-foreground">{pro.bio}</p>}
        </div>
      </div>
    </Link>
  );
}
