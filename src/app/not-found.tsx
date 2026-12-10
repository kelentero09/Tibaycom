import Link from 'next/link';
import { NotFoundState } from '@/components/not-found-state';
import { Logo } from '@/components/site-shell';

const links = [
  { href: '/directory', label: 'Find professionals' },
  { href: '/community', label: 'Community' },
  { href: '/pricing', label: 'Pricing' },
];

/**
 * Addresses that match no route. This renders outside the site layout, so it carries a small header of its own.
 * It is prepared once at build time, which is why it uses plain links rather than the signed-in site header
 * (that one reads the session and the database on every request).
 */
export default function NotFound() {
  return (
    <>
      <header className="border-b bg-background">
        <div className="hazard-stripe h-1" aria-hidden />
        <div className="container-page flex h-14 items-center justify-between gap-3">
          <Logo />
          <nav aria-label="Main" className="flex items-center gap-1 text-sm">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-md px-2 py-2 font-medium text-muted-foreground hover:bg-muted hover:text-foreground max-sm:[&:not(:first-child)]:hidden sm:px-3">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" className="flex flex-1">
        <NotFoundState />
      </main>
    </>
  );
}
