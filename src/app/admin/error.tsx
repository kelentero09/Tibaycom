'use client';

import { ErrorState } from '@/components/error-state';

/** Keeps the admin navigation on screen when one admin page fails. */
export default function AdminError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState {...props} homeHref="/admin" />;
}
