'use client';

import { ErrorState } from '@/components/error-state';

/** Renders inside the site layout, so the header, navigation and footer stay available when a page fails. */
export default function SiteError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState {...props} />;
}
