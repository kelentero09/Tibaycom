'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown';

type NavLink = { href: string; label: string };

/** True on the section itself and on every page under it (/directory, /directory/cebu…). */
const isCurrent = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** The header links on wider screens. The section the visitor is in is darker and underlined in the brand yellow. */
export function MainNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 text-sm sm:flex">
      {links.map((link) => {
        const current = isCurrent(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'relative rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap hover:bg-muted hover:text-foreground',
              current ? 'text-foreground after:absolute after:inset-x-3 after:bottom-0.5 after:h-0.5 after:rounded-full after:bg-brand' : 'text-muted-foreground',
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Phone navigation: one menu button instead of a second header row. The row of links did not fit small screens
 * (least of all in Filipino) and pushed "Log in" off the edge; a menu always fits and keeps the header one row tall.
 */
export function MobileNav({ links, account, label }: { links: NavLink[]; account: NavLink[]; label: string }) {
  const pathname = usePathname();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex size-10 items-center justify-center rounded-md text-foreground hover:bg-muted sm:hidden" aria-label={label}>
        <Menu className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-60">
        {links.map((link) => (
          <DropdownMenuItem key={link.href} asChild className={cn('min-h-11 text-base', isCurrent(pathname, link.href) && 'border-l-4 border-brand bg-muted font-semibold')}>
            <Link href={link.href} aria-current={isCurrent(pathname, link.href) ? 'page' : undefined}>
              {link.label}
            </Link>
          </DropdownMenuItem>
        ))}
        {account.length > 0 && <DropdownMenuSeparator />}
        {account.map((link) => (
          <DropdownMenuItem key={link.href} asChild className="min-h-11 text-base font-semibold">
            <Link href={link.href}>{link.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
