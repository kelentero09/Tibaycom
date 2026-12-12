import Link from 'next/link';
import { ArrowRight, Check, FileText, Images, QrCode, Search } from 'lucide-react';
import { PostCard, type PostCardData } from '@/components/community/post-card';
import { MemberHome } from '@/components/home/member-home';
import { PricingTable } from '@/components/pricing-table';
import { ProfessionalCard } from '@/components/professional-card';
import { Button } from '@/components/ui/button';
import { PROFESSIONS } from '@/lib/professions';
import { feedQuerySchema } from '@/lib/validation';
import { getSession } from '@/server/auth';
import { getFeed } from '@/server/community';
import { getPlanConfig } from '@/server/entitlements';
import { getT } from '@/server/locale';
import { getMemberAvatars, searchDirectory } from '@/server/profiles';
import { imageUrl } from '@/server/storage';
import { BlueprintHouse } from '@/components/home/blueprint-house';

const featureIcons = [Images, FileText, Search, QrCode];
/** Hero social-proof line. A fixed marketing figure chosen by the owner — it is NOT the real member count. */
const MEMBERS_TEXT = 'Joined by 5,000+ members and growing';

const featuredProfessions = ['general-contractor', 'architect', 'civil-engineer', 'electrician', 'plumber', 'carpenter', 'painter', 'welder'];

/** Rough rendered height (px) of a PostCard in the two-column desktop layout, where a card is about 520px wide inside. */
function estimatePostHeight(post: PostCardData) {
  const shown = post.body.length > 400 ? post.body.slice(0, 400) : post.body;
  const lines = shown.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 62)), 0);
  const n = post.photos.length;
  const photos = n === 0 ? 0 : n === 1 ? 337 : Math.ceil(n / 2) * 263 + 12;
  return 180 + lines * 26 + (post.body.length > 400 ? 24 : 0) + (post.project ? 24 : 0) + photos;
}

/** Splits posts into two columns, always adding the next post to the column that is shorter so far. */
function balanceColumns(posts: PostCardData[]) {
  const left: { post: PostCardData; index: number }[] = [];
  const right: typeof left = [];
  let leftHeight = 0;
  let rightHeight = 0;
  posts.forEach((post, index) => {
    const height = estimatePostHeight(post) + 16;
    if (rightHeight < leftHeight) {
      right.push({ post, index });
      rightHeight += height;
    } else {
      left.push({ post, index });
      leftHeight += height;
    }
  });
  return [left, right];
}

export default async function HomePage() {
  const session = await getSession();
  // Members get their own home: shortcuts, the community feed and professionals nearby.
  if (session) return <MemberHome user={{ id: session.user.id, name: session.user.name }} />;
  const [config, latest, t, faces, feed] = await Promise.all([getPlanConfig(), searchDirectory({ page: 1 }), getT(), getMemberAvatars(5), getFeed(feedQuerySchema.parse({}), null)]);
  const posts = [...feed.featured, ...feed.posts].slice(0, 6);
  const postColumns = balanceColumns(posts);
  const joinHref = '/register';
  return (
    <>
      <section className="relative overflow-hidden bg-primary text-primary-foreground">
        <div className="bg-blueprint-dark pointer-events-none absolute inset-0" aria-hidden />
        <div className="container-page relative grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="grid gap-6">
            <p className="stagger eyebrow text-white/80" style={{ '--i': 0 } as React.CSSProperties}>
              {t.home.badge}
            </p>
            <h1 className="stagger max-w-2xl text-5xl font-bold uppercase leading-[0.98] sm:text-7xl" style={{ '--i': 1 } as React.CSSProperties}>
              {t.home.title}
            </h1>
            <p className="stagger max-w-xl text-lg leading-relaxed text-white/75" style={{ '--i': 2 } as React.CSSProperties}>
              {t.home.subtitle}
            </p>
            <div className="stagger flex flex-col gap-3 sm:flex-row" style={{ '--i': 3 } as React.CSSProperties}>
              <Button asChild size="lg" variant="accent" className="group">
                <Link href={joinHref}>
                  {t.home.ctaPrimary} <ArrowRight className="transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-white/35 bg-transparent text-white hover:border-white hover:bg-white/10">
                <Link href="/directory">{t.home.ctaSecondary}</Link>
              </Button>
            </div>
            <ul className="stagger flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/75" style={{ '--i': 4 } as React.CSSProperties}>
              {t.home.trust.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check className="size-4 text-brand" aria-hidden /> {item}
                </li>
              ))}
            </ul>
            <div className="stagger flex flex-wrap items-center gap-3 border-t border-white/15 pt-5" style={{ '--i': 5 } as React.CSSProperties}>
              {faces.length > 0 && (
                <ul className="flex -space-x-2.5" aria-hidden>
                  {faces.map((f) => (
                    <li key={f.username} className="size-9 overflow-hidden rounded-full border-2 border-primary bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageUrl(f.avatarKey)!} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-sm font-medium">{MEMBERS_TEXT}</p>
              <p className="text-sm text-white/70 sm:ml-auto">
                Already a member?{' '}
                <Link href="/login" className="font-semibold text-brand underline-offset-4 hover:underline">
                  Log in
                </Link>
              </p>
            </div>
          </div>
          <BlueprintHouse className="stagger hidden w-full text-white/85 lg:block" />
        </div>
      </section>

      <section className="container-page grid gap-8 py-16" aria-labelledby="features-heading">
        <p className="eyebrow -mb-5 text-muted-foreground">01</p>
        <h2 id="features-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
          {t.home.featuresTitle}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {t.home.features.map((feature, index) => {
            const Icon = featureIcons[index] ?? Images;
            return (
              <li key={feature.title} className="grid gap-3 rounded-xl border border-t-4 border-t-primary bg-background p-6 shadow-card">
                <span className="flex size-11 items-center justify-center rounded-md bg-brand text-brand-foreground">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="text-lg font-semibold">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {posts.length > 0 && (
        <section className="border-y bg-subtle" aria-labelledby="community-heading">
          <div className="container-page grid gap-6 py-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="grid gap-1.5">
                <p className="eyebrow text-muted-foreground">02</p>
                <h2 id="community-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
                  Latest from the community
                </h2>
                <p className="text-muted-foreground">Site updates, finished projects, crews hiring and people looking for work — happening now on Tibay PH.</p>
              </div>
              <Link href="/community" className="shrink-0 text-sm font-medium text-accent underline-offset-4 hover:underline">
                See all posts →
              </Link>
            </div>
            {/* Masonry: each post goes under the shorter column. On a phone the columns dissolve (`contents`) and `order` restores newest-first. */}
            <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
              {postColumns.map((column, c) => (
                <ul key={c} className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
                  {column.map(({ post, index }) => (
                    <li key={post.id} style={{ order: index }}>
                      {/* Visitors can read everything; hearting or commenting sends them to log in first. */}
                      <PostCard post={post} viewer={{ signedIn: false, isAuthor: false }} />
                    </li>
                  ))}
                </ul>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-4 shadow-card">
              <p className="text-sm text-muted-foreground">Join free to post updates, heart and comment.</p>
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/login?next=/community">Log in</Link>
                </Button>
                <Button asChild size="sm" variant="accent">
                  <Link href={joinHref}>Join free</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="relative bg-primary text-primary-foreground" aria-labelledby="steps-heading">
        <div className="bg-capiz pointer-events-none absolute inset-0" aria-hidden />
        <div className="container-page relative grid gap-8 py-16">
          <p className="eyebrow -mb-5 text-white/70">03</p>
          <h2 id="steps-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
            {t.home.stepsTitle}
          </h2>
          <ol className="grid gap-6 sm:grid-cols-3">
            {t.home.steps.map((step, index) => (
              <li key={step.title} className="grid content-start gap-2 border-t-2 border-brand pt-5">
                <span className="font-display text-5xl font-bold leading-none text-brand">0{index + 1}</span>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="text-sm leading-relaxed text-white/75">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-b bg-subtle" aria-labelledby="browse-heading">
        <div className="container-page grid gap-6 py-16">
          <div className="flex items-end justify-between gap-4">
            <div className="grid gap-1.5">
              <p className="eyebrow text-muted-foreground">04</p>
              <h2 id="browse-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
                {t.home.browseTitle}
              </h2>
            </div>
            <Link href="/directory" className="hidden shrink-0 text-sm font-medium text-accent underline-offset-4 hover:underline sm:block">
              {t.home.browseAll} →
            </Link>
          </div>
          <ul className="flex flex-wrap gap-2">
            {featuredProfessions.map((slug) => (
              <li key={slug}>
                <Link href={`/directory?profession=${slug}`} className="inline-flex min-h-10 items-center rounded-md border bg-background px-4 text-sm font-medium shadow-card hover:border-primary hover:shadow-lift">
                  {PROFESSIONS.find((p) => p.slug === slug)?.label}
                </Link>
              </li>
            ))}
          </ul>
          {latest.results.length > 0 && (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {latest.results.slice(0, 6).map((pro) => (
                <li key={pro.id}>
                  <ProfessionalCard pro={pro} headingLevel="h3" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="container-page grid gap-8 py-16" aria-labelledby="pricing-heading">
        <div className="grid gap-1.5">
          <p className="eyebrow text-muted-foreground">05</p>
          <h2 id="pricing-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
            {t.home.pricingTitle}
          </h2>
          <p className="text-muted-foreground">{t.home.pricingSubtitle}</p>
        </div>
        <PricingTable config={config} freeHref={joinHref} premiumHref="/pricing" labels={t.pricing} compact />
        <Link href="/pricing" className="w-fit text-sm font-medium text-accent underline-offset-4 hover:underline">
          {t.home.compare} →
        </Link>
      </section>

      <section className="container-page pb-4">
        <div className="relative grid gap-5 overflow-hidden rounded-2xl bg-primary px-6 pb-12 pt-14 text-primary-foreground sm:px-12">
          <div className="bg-blueprint-dark pointer-events-none absolute inset-0" aria-hidden />
          <div className="hazard-stripe absolute inset-x-0 top-0 h-2" aria-hidden />
          <h2 className="relative max-w-xl text-3xl font-semibold uppercase sm:text-4xl">{t.home.finalTitle}</h2>
          <p className="relative text-white/75">{t.home.finalBody}</p>
          <Button asChild size="lg" variant="accent" className="relative w-fit">
            <Link href={joinHref}>
              {t.home.ctaPrimary} <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
