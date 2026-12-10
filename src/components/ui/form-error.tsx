'use client';

import { useEffect, useRef } from 'react';
import { Alert } from './misc';

/**
 * The error message of a form. On a phone the Save button is often a screen or more below where this renders, so a
 * message that merely appears would go unseen ("I tapped Save and nothing happened"). Each time an error is set it
 * is scrolled into view and focused, which also makes screen readers read it.
 */
export function FormError({ message, className }: { message: string | null | undefined; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!message || !el) return;
    el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  }, [message]);
  if (!message) return null;
  return (
    <Alert ref={ref} variant="destructive" tabIndex={-1} className={className}>
      {message}
    </Alert>
  );
}
