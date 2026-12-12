import Link from 'next/link';
import { getSession, isAdmin } from '@/server/auth';
import { countUnreadNotifications } from '@/server/community';
import { getLocale, getT } from '@/server/locale';
import { countNewInquiries, getProfileByUserId } from '@/server/profiles';
import { countUnreadSentRequests } from '@/server/inquiries';
import { NotificationBell } from './community/notification-bell';
import { LanguageToggle } from './language-toggle';
import { MobileNav } from './mobile-nav';
import { Button } from './ui/button';
import { UserMenu } from './user-menu';

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={`group inline-flex items-center gap-2 ${className ?? ''}`} aria-label="Tibay PH home">
      {/* The Tibay PH mark: a roof over a "T" with a yellow post. Same drawing as src/app/icon.svg. */}
      <svg viewBox="0 0 32 32" className="size-8 shrink-0 transition-transform duration-200 group-hover:-rotate-6" aria-hidden>
        <rect width="32" height="32" rx="4" fill="#1e1e20" />
        <path d="M5.2 15.6 16 6.6l10.8 9" fill="none" stroke="#ffc21a" strokeWidth="2.5" />
        <path d="M10.4 16.5h11.2v2.7h-4v7.5h-3.2v-7.5h-4z" fill="#fff" />
        <rect x="19.5" y="21.6" width="2.6" height="5.1" fill="#ffc21a" />
      </svg>
      <span className="inline-flex items-center gap-1.5 font-display text-2xl font-bold uppercase leading-none tracking-wide">
        Tibay
        <span className="rounded-sm bg-brand px-1 py-0.5 text-xl leading-none text-brand-foreground">PH</span>
      </span>
    </Link>
  );
}

const navLink = 'rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground';

export async function SiteHeader() {
  const [session, t, locale] = await Promise.all([getSession(), getT(), getLocale()]);
  const profile = session ? await getProfileByUserId(session.user.id) : null;
  const [newInquiries, unreadNotifications, unreadReplies] = await Promise.all([
    profile && profile.intent !== 'seeking_contractor' ? countNewInquiries(profile.id) : 0,
    session ? countUnreadNotifications(session.user.id) : 0,
    session ? countUnreadSentRequests(session.user.id) : 0,
  ]);
  return (
    <header data-no-print className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
      <div className="hazard-stripe h-1" aria-hidden />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow-lift">
        Skip to content
      </a>
      <div className="container-page flex h-14 items-center justify-between gap-3">
        <div className="flex items-center gap-5">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-1 text-sm sm:flex">
            <Link href="/directory" className={navLink}>
              {t.nav.find}
            </Link>
            <Link href="/community" className={navLink}>
              {t.nav.community}
            </Link>
            <Link href="/pricing" className={navLink}>
              {t.nav.pricing}
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-1">
          <LanguageToggle locale={locale} label={t.nav.language} />
          {session && <NotificationBell initialUnread={unreadNotifications} />}
          {session ? (
            <UserMenu name={session.user.name} email={session.user.email} username={profile?.username ?? null} isAdmin={isAdmin(session.user)} newInquiries={newInquiries} unreadReplies={unreadReplies} takesRequests={profile?.intent !== 'seeking_contractor'} />
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">{t.nav.login}</Link>
              </Button>
              {/* On a phone the join and log-in links live in the menu: the Filipino label alone is wider than the space left. */}
              <Button asChild size="sm" className="hidden sm:inline-flex">
                <Link href="/register">{t.nav.join}</Link>
              </Button>
            </>
          )}
          <MobileNav
            label="Menu"
            links={[
              { href: '/directory', label: t.nav.find },
              { href: '/community', label: t.nav.community },
              { href: '/pricing', label: t.nav.pricing },
            ]}
            account={
              session
                ? []
                : [
                    { href: '/login', label: t.nav.login },
                    { href: '/register', label: t.nav.join },
                  ]
            }
          />
        </div>
      </div>
    </header>
  );
}

export async function SiteFooter() {
  const t = await getT();
  const links = [
    { href: '/directory', label: t.footer.directory },
    { href: '/pricing', label: t.footer.pricing },
    { href: '/about', label: t.footer.about },
    { href: '/contact', label: t.footer.contact },
    { href: '/privacy', label: t.footer.privacy },
    { href: '/terms', label: t.footer.terms },
  ];
  return (
    <footer data-no-print className="relative mt-20 bg-primary text-primary-foreground">
      <div className="bg-capiz pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative h-1 bg-brand" aria-hidden />
      <div className="container-page relative flex flex-col gap-8 py-12 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-3">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-white/70">{t.footer.tagline}</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-2.5 text-sm">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="text-white/75 underline-offset-4 hover:text-brand hover:underline">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="container-page relative border-t border-white/15 py-5 text-xs text-white/60">
        © {new Date().getFullYear()} Tibay PH. {t.footer.rights}
      </div>
    </footer>
  );
}
