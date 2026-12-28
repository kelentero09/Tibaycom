import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Award, BadgeCheck, BriefcaseBusiness, CalendarRange, CheckCircle2, EyeOff, FolderOpen, Globe, MapPin, MessageCircle, Phone, Sparkles, Star } from 'lucide-react';
import { ImageUpload } from '@/components/profile/image-upload';
import { ProfileCompleteness } from '@/components/profile/profile-completeness';
import { ProfileEditor } from '@/components/profile/profile-editor';
import { ProjectEditor } from '@/components/profile/project-editor';
import { InquiryDialog, ReportDialog, ShareTools } from '@/components/profile/visitor-tools';
import { ReviewsSection } from '@/components/reviews/reviews-section';
import { RatingBadge } from '@/components/reviews/stars';
import { StatBeacon } from '@/components/stat-beacon';
import { Button } from '@/components/ui/button';
import { Alert, Badge, EmptyState } from '@/components/ui/misc';
import { UpgradeBanner } from '@/components/upgrade-prompt';
import { joinLink } from '@/lib/attribution';
import { INTENT_INFO, isProfessionalIntent, PROJECT_STATUS_LABELS, projectPeriod } from '@/lib/vocabulary';
import { profileCompleteness } from '@/lib/completeness';
import { isProfession, professionLabel } from '@/lib/professions';
import { isSampleId } from '@/lib/sample';
import { LICENSE_LABELS } from '@/lib/validation';
import { getSession, isAdmin } from '@/server/auth';
import { getEnv } from '@/server/db';
import { getPlanConfig } from '@/server/entitlements';
import { FOUNDING_LIMIT } from '@/server/growth';
import { getFullProfile } from '@/server/profiles';
import { getReviewSummary, listReviews } from '@/server/reviews';
import { imageUrl } from '@/server/storage';

type Props = { params: Promise<{ username: string }>; searchParams: Promise<{ welcome?: string; view?: string; edit?: string }> };

const load = cache(async (username: string, preview: boolean) => {
  const session = await getSession();
  return getFullProfile(username, session?.user.id ?? null, session ? isAdmin(session.user) : false, preview);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).username, false);
  if (!data) return { title: 'Profile not found', robots: { index: false } };
  const { profile, professions } = data;
  const roles = professions.map(professionLabel).join(', ');
  const place = [profile.city, profile.province].filter(Boolean).join(', ');
  const title = `${profile.businessName} — ${roles || 'Construction professional'}${place ? ` in ${place}` : ''}`;
  const description = (profile.bio || `View projects and request a quotation from ${profile.businessName} on Tibay PH.`).slice(0, 160);
  const image = imageUrl(profile.coverKey ?? profile.logoKey ?? profile.avatarKey);
  const hidden = profile.status !== 'active' || !profile.isPublished || isSampleId(profile.id);
  return {
    title,
    description,
    alternates: { canonical: `/p/${profile.username}` },
    robots: hidden ? { index: false } : undefined,
    openGraph: { title, description, type: 'profile', url: `/p/${profile.username}`, ...(image ? { images: [image] } : {}) },
  };
}

function Section({ id, title, action, children }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-28 gap-5 py-8 first:pt-2" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="font-sans text-xl font-semibold tracking-tight sm:text-2xl">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const statusVariant = { planning: 'outline', ongoing: 'warning', completed: 'success' } as const;

/** Request time for relative dates (kept out of render for the purity lint rule). */
const currentTime = () => Date.now();


export default async function ProfilePage({ params, searchParams }: Props) {
  const { welcome, view, edit } = await searchParams;
  const preview = view === 'public';
  const data = await load((await params).username, preview);
  if (!data) notFound();
  const { profile, professions, specializations, projects, entitlements, isOwner, hiddenProjectCount } = data;
  /** Owner in edit mode. In preview the owner sees the visitor page. */
  const editing = isOwner && !preview;
  const visitor = !editing;
  const env = getEnv();
  const pageUrl = `${env.PUBLIC_SITE_URL}/p/${profile.username}`;
  const place = [profile.city, profile.province].filter(Boolean).join(', ');
  const cover = imageUrl(profile.coverKey);
  const avatar = imageUrl(profile.avatarKey);
  const logo = imageUrl(profile.logoKey);
  const photoLimit = entitlements.limits.photosPerProject;
  const professional = isProfessionalIntent(profile.intent);
  const premiumLimits = editing ? (await getPlanConfig()).limits.premium : null;
  const telHref = profile.phone ? `tel:${profile.phone.replace(/[^+\d]/g, '')}` : null;
  const session = await getSession();
  const viewerId = session?.user.id ?? null;
  const [reviewSummary, reviews] = await Promise.all([professional ? getReviewSummary(profile.id) : null, professional ? listReviews(profile.id) : []]);
  const now = currentTime();
  const atProjectLimit = entitlements.limits.projects !== null && projects.length >= entitlements.limits.projects;
  const services = [...new Set([...specializations, ...profile.services])];
  const completed = projects.filter((p) => p.status === 'completed').length;
  const ongoing = projects.filter((p) => p.status === 'ongoing').length;
  const canInquire = visitor && !isOwner && professional;
  // The licence number is public only once an administrator has confirmed it.
  const verifiedLicense =
    professional && profile.licenseType && profile.licenseVerifiedAt
      ? { label: LICENSE_LABELS[profile.licenseType], number: profile.licenseNumber, since: profile.licenseVerifiedAt }
      : null;
  const completeness = editing && professional ? profileCompleteness({ ...profile, projectsWithPhotos: projects.filter((p) => p.photos.length > 0).length }) : null;

  const nav = [
    { id: 'about', label: 'About', show: !!profile.bio || editing },
    { id: 'projects', label: 'Projects', show: professional },
    { id: 'business', label: 'Business', show: professional },
    { id: 'services', label: 'Services', show: professional && services.length > 0 },
    { id: 'areas', label: 'Areas', show: professional && profile.serviceAreas.length > 0 },
    { id: 'reviews', label: reviewSummary?.count ? `Reviews (${reviewSummary.count})` : 'Reviews', show: professional },
    { id: 'contact', label: 'Contact', show: true },
  ].filter((n) => n.show);

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const stats = [
    { label: profile.yearsExperience ? `${plural(profile.yearsExperience, 'year')} of experience` : '', icon: BriefcaseBusiness },
    { label: completed ? `${plural(completed, 'project')} completed` : '', icon: CheckCircle2 },
    { label: ongoing ? `${plural(ongoing, 'project')} ongoing` : '', icon: CalendarRange },
  ].filter((s) => s.label);

  const projectHref = (id: string) => `/p/${profile.username}/projects/${id}${preview ? '?view=public' : ''}`;
  /** Up to four photos across the top of the page: the cover, then project photos (two per project at most). */
  const strip = [
    ...(cover ? [{ src: cover, alt: '', href: null as string | null }] : []),
    ...projects.flatMap((p) => p.photos.slice(0, 2).map((photo) => ({ src: imageUrl(photo.key)!, alt: p.title, href: projectHref(p.id) as string | null }))),
  ].slice(0, 4);
  const stripColumns = ['', 'sm:grid-cols-1', 'sm:grid-cols-2', 'sm:grid-cols-3', 'sm:grid-cols-4'];

  const details: { label: string; value: React.ReactNode }[] = [
    { label: 'Business name', value: profile.businessName },
    ...(telHref
      ? [
          {
            label: 'Phone number',
            value: (
              <a href={telHref} data-stat="contact" className="underline-offset-4 hover:underline">
                {profile.phone}
              </a>
            ),
          },
        ]
      : []),
    ...(place ? [{ label: 'Location', value: place }] : []),
    ...(professions.length ? [{ label: 'Category', value: professions.map(professionLabel).join(', ') }] : []),
    ...(profile.yearsExperience ? [{ label: 'Experience', value: plural(profile.yearsExperience, 'year') }] : []),
    ...(verifiedLicense
      ? [
          {
            label: `${verifiedLicense.label} number`,
            value: `${verifiedLicense.number} · checked by Tibay PH on ${verifiedLicense.since.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' })}`,
          },
        ]
      : []),
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: profile.businessName,
    description: profile.bio || undefined,
    url: pageUrl,
    image: avatar || logo ? `${env.PUBLIC_SITE_URL}${avatar ?? logo}` : undefined,
    telephone: profile.phone || undefined,
    address: place ? { '@type': 'PostalAddress', addressLocality: profile.city, addressRegion: profile.province, addressCountry: 'PH' } : undefined,
    areaServed: profile.serviceAreas.length ? profile.serviceAreas : undefined,
    aggregateRating:
      reviewSummary?.count && !isSampleId(profile.id) ? { '@type': 'AggregateRating', ratingValue: reviewSummary.average, bestRating: 5, worstRating: 1, reviewCount: reviewSummary.count } : undefined,
  };
  /** Home › Professionals › (first profession) › this business: the trail search results show above the title. */
  const crumbs = [
    { name: 'Tibay PH', url: `${env.PUBLIC_SITE_URL}/` },
    { name: 'Professionals', url: `${env.PUBLIC_SITE_URL}/directory` },
    ...(professions[0] ? [{ name: `${professionLabel(professions[0])}s`, url: `${env.PUBLIC_SITE_URL}/directory?profession=${professions[0]}` }] : []),
    { name: profile.businessName, url: pageUrl },
  ];
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({ '@type': 'ListItem', position: i + 1, name: crumb.name, item: crumb.url })),
  };

  return (
    <>
      {professional && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([jsonLd, breadcrumbLd]).replace(/</g, '\\u003c') }} />}

      {!isOwner && <StatBeacon username={profile.username} />}

      {/* Opened from “Edit profile” in the account menu, which links here with ?edit=1. */}
      {editing && edit && (
        <ProfileEditor
          initial={{
            intent: profile.intent,
            businessName: profile.businessName,
            bio: profile.bio,
            professions,
            specializations,
            services: profile.services,
            yearsExperience: profile.yearsExperience,
            province: profile.province,
            city: profile.city,
            serviceAreas: profile.serviceAreas,
            phone: profile.phone,
            contactEmail: profile.contactEmail,
            facebookUrl: profile.facebookUrl,
            messengerUrl: profile.messengerUrl,
            isPublished: profile.isPublished,
            licenseType: profile.licenseType,
            licenseNumber: profile.licenseNumber,
            emailUpdates: profile.emailUpdates,
          }}
          licenseVerified={!!profile.licenseVerifiedAt}
        />
      )}

      {/* Photo strip: the cover first, then the newest project photos. */}
      {(strip.length > 0 || editing) && (
        <div className="container-page pt-4">
          <div className="relative">
            {strip.length > 0 ? (
              <ul className={`flex snap-x gap-2 overflow-x-auto rounded-xl sm:grid sm:overflow-hidden ${stripColumns[strip.length]}`}>
                {strip.map((photo, i) => {
                  // eslint-disable-next-line @next/next/no-img-element
                  const image = <img src={photo.src} alt={photo.alt} data-fade className="size-full object-cover" fetchPriority={i === 0 ? 'high' : undefined} loading={i === 0 ? undefined : 'lazy'} />;
                  return (
                    <li key={photo.src} className={`h-52 shrink-0 snap-start bg-muted sm:h-72 sm:min-w-0 ${strip.length > 1 ? 'w-[82%] sm:w-auto' : 'w-full'}`}>
                      {photo.href ? (
                        <Link href={photo.href} className="block size-full" aria-label={`Project: ${photo.alt}`}>
                          {image}
                        </Link>
                      ) : (
                        image
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="flex h-40 items-center justify-center rounded-xl border border-dashed bg-subtle text-sm text-muted-foreground">Add a cover photo or a project to show your work here.</div>
            )}
            {editing && <ImageUpload kind="cover" label="Cover photo" className="absolute bottom-3 right-3" locked={!entitlements.limits.customCoverPhoto} />}
          </div>
        </div>
      )}

      {/* Name, rating and trust signals */}
      <header className="container-page flex flex-col gap-5 pt-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="relative shrink-0">
            <div className="flex size-20 items-center justify-center overflow-hidden rounded-full border bg-muted text-3xl font-semibold text-muted-foreground sm:size-24">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {avatar ? <img src={avatar} alt={`${profile.businessName} profile photo`} className="size-full object-cover" /> : profile.businessName[0]?.toUpperCase()}
            </div>
            {editing && <ImageUpload kind="avatar" label="Photo" maxDimension={640} className="absolute -bottom-2 left-1/2 -translate-x-1/2" />}
          </div>
          <div className="grid min-w-0 gap-2">
            <h1 className="font-sans text-2xl font-semibold tracking-tight sm:text-3xl">{profile.businessName}</h1>
            {reviewSummary && reviewSummary.count > 0 && (
              <a href="#reviews" className="justify-self-start rounded-md hover:underline">
                <RatingBadge average={reviewSummary.average} count={reviewSummary.count} className="text-base" />
              </a>
            )}
            <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
              {verifiedLicense && (
                <li>
                  <a href="#business" title={`${verifiedLicense.label} checked by Tibay PH`} className="inline-flex items-center gap-1.5 font-medium text-success hover:underline">
                    <BadgeCheck className="size-4" aria-hidden /> Verified licence
                  </a>
                </li>
              )}
              {entitlements.plan === 'premium' && (
                <li className="inline-flex items-center gap-1.5 font-medium">
                  <Sparkles className="size-4 text-brand-strong" aria-hidden /> Premium
                </li>
              )}
              {professional && profile.foundingNumber !== null && (
                <li className="inline-flex items-center gap-1.5 font-medium" title={`One of the first ${FOUNDING_LIMIT} builders on Tibay PH`}>
                  <Award className="size-4 text-accent" aria-hidden /> Founding Builder
                </li>
              )}
              <li className="inline-flex items-center gap-1.5 text-muted-foreground">
                <CheckCircle2 className="size-4" aria-hidden /> {INTENT_INFO[profile.intent].badge}
              </li>
            </ul>
            {(professions.length > 0 || place) && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                {professions.map((slug, i) => (
                  <span key={slug}>
                    <Link href={isProfession(slug) ? `/directory?profession=${slug}` : `/directory?q=${encodeURIComponent(slug)}`} className="text-foreground underline-offset-4 hover:underline">
                      {professionLabel(slug)}
                    </Link>
                    {i < professions.length - 1 && ','}
                  </span>
                ))}
                {place && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-4" aria-hidden /> {place}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={`${profile.businessName} logo`} className="h-11 max-w-28 rounded-md border bg-white object-contain p-1" />
          )}
          {editing && <ImageUpload kind="logo" label={logo ? 'Change logo' : 'Logo'} maxDimension={640} />}
          <div className="hidden gap-2 sm:flex">
            {professional && visitor && (
              <Button asChild variant="outline">
                <a href="#reviews">
                  <Star aria-hidden /> Write a review
                </a>
              </Button>
            )}
            <ShareTools url={pageUrl} businessName={profile.businessName} />
            {/* On wide screens the contact card beside the page carries this button. */}
            {canInquire && (
              <div className="lg:hidden">
                <InquiryDialog username={profile.username} businessName={profile.businessName} siteKey={env.TURNSTILE_SITE_KEY} size="md" />
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Section tabs */}
      {nav.length > 2 && (
        <nav aria-label="Page sections" className="sticky top-[var(--header-h)] z-20 mt-6 border-b bg-background/95 backdrop-blur">
          <ul className="container-page flex gap-6 overflow-x-auto text-sm">
            {nav.map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} className="-mb-px inline-flex min-h-12 items-center whitespace-nowrap border-b-2 border-transparent font-medium text-muted-foreground hover:border-foreground hover:text-foreground">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className={`container-page grid gap-6 pb-10 pt-6 ${canInquire ? 'max-sm:pb-28' : ''}`}>
        {editing && welcome && <Alert variant="success">Your page is live. Add a photo, a short description and your first project so people can see your work.</Alert>}
        {editing && !profile.isPublished && (
          <Alert variant="warning">
            <EyeOff className="mr-1.5 inline size-4" aria-hidden /> Your page is hidden. Turn on “Show my profile publicly” in Edit profile (in the account menu) to appear in the directory.
          </Alert>
        )}
        {profile.status === 'suspended' && <Alert variant="destructive">This profile has been suspended by Tibay PH and is not visible to the public.</Alert>}
        {completeness && <ProfileCompleteness percent={completeness.percent} missing={completeness.missing} />}
        {editing && professional && profile.licenseNumber && !profile.licenseVerifiedAt && (
          <Alert>
            Your licence number is waiting to be checked by Tibay PH. The “Verified licence” badge appears on your page once it is confirmed; until then the number is not shown to
            visitors.
          </Alert>
        )}

        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="grid min-w-0 grid-cols-1 content-start divide-y">
            {(profile.bio || editing || (professional && stats.length > 0)) && (
              <Section id="about" title={professional ? 'About us' : 'About me'}>
                {professional && stats.length > 0 && (
                  <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
                    {stats.map(({ label, icon: Icon }) => (
                      <li key={label} className="inline-flex items-center gap-2">
                        <Icon className="size-4 text-accent" aria-hidden /> {label}
                      </li>
                    ))}
                  </ul>
                )}
                {profile.bio ? (
                  <p className="max-w-3xl whitespace-pre-line text-base leading-relaxed text-foreground/90">{profile.bio}</p>
                ) : editing ? (
                  <p className="text-sm text-muted-foreground">
                    Tell people about yourself and your work.{' '}
                    <Link href={`/p/${profile.username}?edit=1`} scroll={false} className="font-medium text-foreground underline underline-offset-4">
                      Edit profile
                    </Link>
                  </p>
                ) : null}
              </Section>
            )}

            {professional && (
              <Section id="projects" title={projects.length ? `${projects.length} project${projects.length === 1 ? '' : 's'}` : 'Projects'} action={editing ? <ProjectEditor canAddProject={!atProjectLimit} photoLimit={photoLimit} /> : undefined}>
                {editing && hiddenProjectCount > 0 ? (
                  <UpgradeBanner
                    title={`${hiddenProjectCount} project${hiddenProjectCount === 1 ? ' is' : 's are'} hidden from visitors.`}
                    body={`Your plan shows ${entitlements.limits.projects} projects publicly. Nothing was deleted — renew Premium to show them all again.`}
                    cta="Show all my projects"
                  />
                ) : editing && entitlements.plan === 'free' && atProjectLimit ? (
                  <UpgradeBanner
                    title={`You’ve used all ${entitlements.limits.projects} project slots.`}
                    body={`Clients choose builders who show more finished work. Premium shows ${premiumLimits && premiumLimits.projects !== null ? `up to ${premiumLimits.projects} projects` : 'unlimited projects'} with ${premiumLimits?.photosPerProject ?? 10} photos each.`}
                    cta="Add more projects"
                  />
                ) : null}
                {projects.length === 0 ? (
                  <EmptyState icon={<FolderOpen />} title="No projects yet" description={editing ? 'Add your first project with photos — profiles with projects get far more inquiries.' : 'No projects have been added yet.'} />
                ) : (
                  <ul className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2">
                    {projects.map((project) => {
                      const coverPhoto = imageUrl(project.photos[0]?.key ?? null);
                      const period = projectPeriod(project);
                      return (
                        <li key={project.id} className="group relative">
                          <Link href={projectHref(project.id)} className="grid gap-3">
                            <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              {coverPhoto ? <img src={coverPhoto} alt="" loading="lazy" decoding="async" data-fade className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" /> : <FolderOpen className="absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />}
                              <Badge variant={statusVariant[project.status]} className="absolute left-3 top-3 bg-background/95 shadow-card">
                                {PROJECT_STATUS_LABELS[project.status]}
                              </Badge>
                              {project.photos.length > 1 && <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{project.photos.length} photos</span>}
                            </div>
                            <div className="grid gap-1">
                              <h3 className="font-semibold group-hover:underline">{project.title}</h3>
                              <p className="text-sm text-muted-foreground">{[project.location, period].filter(Boolean).join(' · ') || ' '}</p>
                              {project.description && <p className="line-clamp-2 text-sm text-foreground/80">{project.description}</p>}
                            </div>
                          </Link>
                          {editing && (
                            <div className="absolute right-3 top-3">
                              <ProjectEditor
                                photoLimit={photoLimit}
                                project={{
                                  id: project.id,
                                  title: project.title,
                                  description: project.description,
                                  location: project.location,
                                  year: project.year,
                                  status: project.status,
                                  startDate: project.startDate,
                                  endDate: project.endDate,
                                  photos: project.photos.map((p) => ({ id: p.id, url: imageUrl(p.key)! })),
                                }}
                              />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            )}

            {professional && (
              <Section id="business" title="Business details">
                <dl className="grid gap-x-10 gap-y-5 text-sm sm:grid-cols-2">
                  {details.map(({ label, value }) => (
                    <div key={label} className="grid gap-1">
                      <dt className="font-semibold">{label}</dt>
                      <dd className="text-foreground/80">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
            )}

            {professional && services.length > 0 && (
              <Section id="services" title="Services provided">
                <ul className="flex flex-wrap gap-2">
                  {services.map((service) => (
                    <li key={service} className="rounded-full border px-3.5 py-1.5 text-sm">
                      {service}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {professional && profile.serviceAreas.length > 0 && (
              <Section id="areas" title="Areas served">
                <ul className="flex flex-wrap gap-2">
                  {profile.serviceAreas.map((area) => (
                    <li key={area} className="rounded-full border px-3.5 py-1.5 text-sm">
                      {area}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {professional && reviewSummary && (
              <Section id="reviews" title={reviewSummary.count ? `${reviewSummary.count} review${reviewSummary.count === 1 ? '' : 's'} for ${profile.businessName}` : 'Reviews'}>
                <ReviewsSection username={profile.username} businessName={profile.businessName} summary={reviewSummary} reviews={reviews} viewer={{ userId: viewerId, isOwner, preview }} now={now} />
              </Section>
            )}
          </div>

          {/* Contact card: beside the page on wide screens, after it on a phone. */}
          <aside id="contact" className="grid scroll-mt-28 content-start gap-3 lg:sticky lg:top-[calc(var(--header-h)+4.5rem)] lg:self-start" aria-labelledby="contact-title">
            <div className="grid gap-4 rounded-xl border bg-background p-5 shadow-card">
              <h2 id="contact-title" className="font-sans text-lg font-semibold tracking-tight">
                Contact {profile.businessName}
              </h2>
              {canInquire && (
                <div className="grid gap-3">
                  <p className="text-sm text-muted-foreground">Planning a build or renovation? Send a request and get a quotation back.</p>
                  <div className="hidden sm:block [&>button]:w-full">
                    <InquiryDialog username={profile.username} businessName={profile.businessName} siteKey={env.TURNSTILE_SITE_KEY} />
                  </div>
                </div>
              )}
              <ul className="grid gap-1 text-sm">
                {telHref && (
                  <li>
                    <a href={telHref} data-stat="contact" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-md px-2 hover:bg-muted">
                      <Phone className="size-4 text-muted-foreground" aria-hidden /> {profile.phone}
                    </a>
                  </li>
                )}
                {profile.messengerUrl && (
                  <li>
                    <a href={profile.messengerUrl} data-stat="contact" target="_blank" rel="noopener noreferrer nofollow" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-md px-2 hover:bg-muted">
                      <MessageCircle className="size-4 text-muted-foreground" aria-hidden /> Message on Messenger
                    </a>
                  </li>
                )}
                {profile.facebookUrl && (
                  <li>
                    <a href={profile.facebookUrl} data-stat="contact" target="_blank" rel="noopener noreferrer nofollow" className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-md px-2 hover:bg-muted">
                      <Globe className="size-4 text-muted-foreground" aria-hidden /> Facebook page
                    </a>
                  </li>
                )}
                {!telHref && !profile.messengerUrl && !profile.facebookUrl && <li className="text-muted-foreground">{editing ? 'Add your phone, Messenger and Facebook in Edit profile.' : 'No public contact details yet.'}</li>}
              </ul>
              {verifiedLicense && (
                <p className="flex items-start gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success">
                  <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {verifiedLicense.label} no. <span className="font-semibold">{verifiedLicense.number}</span>, checked by Tibay PH.
                  </span>
                </p>
              )}
              <div className="sm:hidden">
                <ShareTools url={pageUrl} businessName={profile.businessName} />
              </div>
            </div>
            {visitor && !isOwner && <ReportDialog username={profile.username} siteKey={env.TURNSTILE_SITE_KEY} />}
          </aside>
        </div>

        {canInquire && (
          <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden" data-no-print>
            {telHref && (
              <Button asChild variant="outline" size="lg" className="shrink-0 max-[359px]:px-4">
                <a href={telHref} data-stat="contact" aria-label={`Call ${profile.businessName}`}>
                  <Phone aria-hidden /> Call
                </a>
              </Button>
            )}
            {/* On the narrowest phones (320px) the two buttons at full size are wider than the screen. */}
            <div className="min-w-0 flex-1 [&>button]:w-full max-[359px]:[&>button]:px-3 max-[359px]:[&>button]:text-sm">
              <InquiryDialog username={profile.username} businessName={profile.businessName} siteKey={env.TURNSTILE_SITE_KEY} />
            </div>
          </div>
        )}

        {!entitlements.limits.removePlatformBranding && (
          <p className="border-t pt-6 text-center text-sm text-muted-foreground">
            Made with{' '}
            <Link href={joinLink(profile.username, 'profile')} className="font-medium text-foreground underline-offset-4 hover:underline">
              Tibay PH
            </Link>{' '}
            — create your own free builder page.
          </p>
        )}
      </div>
    </>
  );
}
