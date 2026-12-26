import Link from 'next/link';
import { ArrowRight, ChartNoAxesColumn, Eye, FileText, Inbox, Lock, MessageSquareText, Search, UserRoundPlus } from 'lucide-react';
import { InviteCard } from '@/components/profile/invite-card';
import { ProfileCompleteness } from '@/components/profile/profile-completeness';
import { joinLink } from '@/lib/attribution';
import { profileCompleteness } from '@/lib/completeness';
import { ProfessionalCard } from '@/components/professional-card';
import { RatingBadge } from '@/components/reviews/stars';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { isProfessionalIntent } from '@/lib/vocabulary';
import { PROFESSIONS } from '@/lib/professions';
import { getEnv } from '@/server/db';
import { getEntitlements } from '@/server/entitlements';
import { getInviteSummary, REFERRAL_REWARD_DAYS } from '@/server/growth';
import { countUnreadSentRequests } from '@/server/inquiries';
import { countNewInquiries, countProjectsWithPhotos, getProfileByUserId, searchDirectory } from '@/server/profiles';
import { getReviewSummary } from '@/server/reviews';
import { imageUrl } from '@/server/storage';

const quickProfessions = ['general-contractor', 'architect', 'civil-engineer', 'electrician', 'plumber', 'carpenter'];

const greeting = () => {
  const hour = Number(new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

/** The home page for signed-in members: their shortcuts, their page and professionals nearby. */
export async function MemberHome({ user }: { user: { id: string; name: string } }) {
  const profile = await getProfileByUserId(user.id);
  const active = profile?.status === 'active';
  const professional = !!profile && isProfessionalIntent(profile.intent);
  const [nearby, newInquiries, unreadReplies, entitlements, summary, projectsWithPhotos, invites] = await Promise.all([
    searchDirectory({ page: 1, province: profile?.province || undefined }),
    professional ? countNewInquiries(profile.id) : 0,
    countUnreadSentRequests(user.id),
    profile ? getEntitlements(user.id) : null,
    professional ? getReviewSummary(profile.id) : null,
    professional ? countProjectsWithPhotos(profile.id) : 0,
    professional ? getInviteSummary(profile.id) : null,
  ]);
  const completeness = professional ? profileCompleteness({ ...profile, projectsWithPhotos }) : null;
  // Fall back to everyone when nobody else is listed in the member's province yet.
  const pros = (nearby.results.length > 1 ? nearby.results : (await searchDirectory({ page: 1 })).results).filter((p) => p.id !== profile?.id).slice(0, 6);
  const firstName = (profile && !professional ? profile.businessName : user.name).trim().split(/\s+/)[0] || 'there';
  const avatar = imageUrl(profile?.avatarKey ?? null);

  const actions: { href: string; label: string; icon: typeof Inbox; count?: number; locked?: boolean }[] = professional
    ? [
        { href: `/p/${profile.username}`, label: 'My page', icon: Eye },
        { href: '/inbox', label: 'Requests', icon: Inbox, count: newInquiries },
        { href: '/quotations/new', label: 'New quotation', icon: FileText },
        // The charts are a Premium feature: a free member sees the padlock here and the prices when they open it.
        { href: '/account/analytics', label: 'Statistics', icon: ChartNoAxesColumn, locked: entitlements?.plan !== 'premium' },
      ]
    : [
        { href: '/directory', label: 'Find a professional', icon: Search },
        { href: '/account/requests', label: 'My requests', icon: MessageSquareText, count: unreadReplies },
        ...(profile ? [{ href: `/p/${profile.username}`, label: 'My page', icon: Eye }] : []),
      ];

  return (
    <div className="container-page grid gap-8 py-8">
      <section className="grid gap-4 rounded-2xl border bg-subtle p-5 sm:p-7" aria-labelledby="welcome-title">
        <div className="grid gap-1">
          <h1 id="welcome-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting()}, {firstName}!
          </h1>
          <p className="text-muted-foreground">Here are your shortcuts and the professionals near you.</p>
        </div>
        <nav aria-label="Shortcuts" className="flex flex-wrap gap-2">
          {actions.map(({ href, label, icon: Icon, count, locked }) => (
            <Button key={href + label} asChild variant="outline" className="bg-background">
              <Link href={href}>
                <Icon aria-hidden /> {label}
                {locked && (
                  <>
                    <Lock className="size-3.5 text-muted-foreground" aria-hidden />
                    <span className="sr-only">(Premium)</span>
                  </>
                )}
                {!!count && <span className="rounded-full bg-accent px-1.5 py-0.5 text-xs font-medium leading-none text-accent-foreground">{count}</span>}
              </Link>
            </Button>
          ))}
        </nav>
      </section>

      {!profile && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-dashed border-accent/40 bg-background p-5">
          <div className="flex items-start gap-3">
            <UserRoundPlus className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden />
            <div className="grid gap-0.5">
              <p className="font-semibold">Finish setting up your account</p>
              <p className="text-muted-foreground text-sm">Create your page to show your work and get found — it takes about two minutes.</p>
            </div>
          </div>
          <Button asChild variant="accent">
            <Link href="/onboarding">
              Create my page <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 grid-cols-1 content-start gap-8">
          <section className="grid gap-3" aria-labelledby="nearby-title">
            <div className="flex items-end justify-between gap-3">
              <h2 id="nearby-title" className="text-xl font-semibold">
                {profile?.province && nearby.results.length > 1 ? `Professionals in ${profile.province}` : 'Professionals on Tibay PH'}
              </h2>
              <Link href={profile?.province ? `/directory?province=${encodeURIComponent(profile.province)}` : '/directory'} className="text-sm font-medium text-accent underline-offset-4 hover:underline">
                See all →
              </Link>
            </div>
            {pros.length === 0 ? (
              <p className="text-sm text-muted-foreground">No professionals listed yet.</p>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {pros.map((pro) => (
                  <li key={pro.id}>
                    <ProfessionalCard pro={pro} headingLevel="h3" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="grid gap-3" aria-labelledby="browse-title">
            <h2 id="browse-title" className="font-semibold">
              Browse by profession
            </h2>
            <ul className="flex flex-wrap gap-2">
              {quickProfessions.map((slug) => (
                <li key={slug}>
                  <Link href={`/directory?profession=${slug}`} className="inline-flex min-h-9 items-center rounded-full border bg-background px-3 text-sm hover:border-foreground/40">
                    {PROFESSIONS.find((p) => p.slug === slug)?.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="grid min-w-0 grid-cols-1 content-start gap-6">
          {completeness && <ProfileCompleteness percent={completeness.percent} missing={completeness.missing} />}
          {profile && (
            <section className="bg-background shadow-card grid gap-3 rounded-xl border p-4" aria-label="Your page">
              <div className="flex items-center gap-3">
                <div className="bg-muted text-muted-foreground flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : profile.businessName[0]?.toUpperCase()}
                </div>
                <div className="grid min-w-0">
                  <p className="truncate font-semibold">{profile.businessName}</p>
                  <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant={entitlements?.plan === 'premium' ? 'accent' : 'outline'}>{entitlements?.plan === 'premium' ? 'Premium' : 'Free plan'}</Badge>
                    {summary && summary.count > 0 ? <RatingBadge average={summary.average} count={summary.count} /> : professional ? <span>No reviews yet</span> : null}
                  </p>
                </div>
              </div>
              {!profile.isPublished && <p className="text-warning text-xs">Your page is hidden from the public.</p>}
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href={`/p/${profile.username}`}>Edit my page</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/p/${profile.username}?view=public`}>Preview</Link>
                </Button>
                {entitlements?.plan !== 'premium' && (
                  <Button asChild size="sm" variant="ghost">
                    <Link href="/pricing">Go Premium</Link>
                  </Button>
                )}
              </div>
            </section>
          )}

          {professional && active && invites && (
            <InviteCard
              url={`${getEnv().PUBLIC_SITE_URL}${joinLink(profile.username, 'invite')}`}
              rewardDays={REFERRAL_REWARD_DAYS}
              invited={invites.invited}
              completed={invites.completed}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
