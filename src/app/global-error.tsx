'use client';

/**
 * Last resort: the root layout itself failed, so nothing from it (styles, fonts, header) can be relied on.
 * Plain markup with inline styles only.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'system-ui, sans-serif', background: '#f5f3ee', color: '#1a1f26' }}>
        <main style={{ maxWidth: 420, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Something went wrong</h1>
          <p style={{ margin: '0 0 20px', lineHeight: 1.5 }}>
            Tibay PH could not load this page. Please try again.{error.digest ? ` Reference: ${error.digest}` : ''}
          </p>
          <button type="button" onClick={reset} style={{ padding: '10px 18px', fontSize: 16, fontWeight: 600, border: 0, borderRadius: 4, background: '#ffc21a', color: '#1a1f26', cursor: 'pointer' }}>
            Try again
          </button>
          <p style={{ marginTop: 16 }}>
            {/* A full page load on purpose: the app shell is what failed, so a client-side <Link> could not recover it. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ color: '#a8430b' }}>
              Go to the home page
            </a>
          </p>
        </main>
      </body>
    </html>
  );
}
