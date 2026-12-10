'use client';

import Link from 'next/link';
import { Menu } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown';

type NavLink = { href: string; label: string };

/**
 * Phone navigation: one menu button instead of a second header row. The row of links did not fit small screens
 * (least of all in Filipino) and pushed "Log in" off the edge; a menu always fits and keeps the header one row tall.
 */
export function MobileNav({ links, account, label }: { links: NavLink[]; account: NavLink[]; label: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex size-10 items-center justify-center rounded-md text-foreground hover:bg-muted sm:hidden" aria-label={label}>
        <Menu className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-60">
        {links.map((link) => (
          <DropdownMenuItem key={link.href} asChild className="min-h-11 text-base">
            <Link href={link.href}>{link.label}</Link>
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
