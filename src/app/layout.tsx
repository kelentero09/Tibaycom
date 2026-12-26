import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import { Toaster } from 'sonner';
import { AttributionCapture } from '@/components/attribution-capture';
import { getLocale } from '@/server/locale';

// Every page reads request-scoped Cloudflare bindings, so nothing is prerendered at build time.
export const dynamic = 'force-dynamic';

const siteUrl = process.env.PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Tibay PH — Find trusted Filipino builders', template: '%s · Tibay PH' },
  description: 'Tibay PH helps Filipino contractors, architects, engineers and skilled workers showcase projects, send professional quotations and get found by clients.',
  openGraph: { type: 'website', siteName: 'Tibay PH', locale: 'en_PH' },
  twitter: { card: 'summary_large_image' },
};

// Self-hosted at build time (no request to Google from the browser). Barlow is a signage-style grotesque: the
// regular cut for text, the condensed cut for titles. Only the Latin files are preloaded (six instead of twelve
// high-priority downloads before first paint); the extended set, which carries the peso sign, loads when first used.
const barlow = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-barlow', display: 'swap' });
const barlowCondensed = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-barlow-condensed', display: 'swap' });

export const viewport: Viewport = { themeColor: '#0f2a47', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale === 'fil' ? 'fil-PH' : 'en-PH'} className={`${barlow.variable} ${barlowCondensed.variable}`}>
      <body className="flex min-h-dvh flex-col">
        {children}
        <AttributionCapture />
        <Toaster position="top-center" richColors closeButton toastOptions={{ className: 'shadow-lift' }} />
      </body>
    </html>
  );
}
