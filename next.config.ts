import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

const isProd = process.env.NODE_ENV === 'production';

// React hydration and Turnstile need inline scripts. PayPal's Subscribe button loads its SDK, frames and images
// from paypal.com / paypalobjects.com. Everything else is locked to same-origin.
const paypal = 'https://*.paypal.com https://*.paypalobjects.com';
// The Meta Pixel (only loaded after a visitor accepts) fetches its script from connect.facebook.net and reports
// events to www.facebook.com.
const metaPixel = 'https://www.facebook.com';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://connect.facebook.net ${paypal}${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${paypal} ${metaPixel}`,
  "font-src 'self' data:",
  `connect-src 'self' ${paypal} ${metaPixel}`,
  `frame-src https://challenges.cloudflare.com ${paypal}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  // Any http:// link that slips into a page is fetched over https instead of being blocked or sent in the clear.
  ...(isProd ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), display-capture=(), browsing-topics=()' },
  // Other sites cannot script this one through a window they opened; the PayPal window this site opens still works.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Images are compressed in the browser and served from R2 by /img — no optimizer needed (keeps costs at zero).
  images: { unoptimized: true },
  // `radix-ui` re-exports every primitive it has. The app uses four (Slot, Dialog, AlertDialog, DropdownMenu);
  // this makes the bundler include only those instead of the whole package in every visitor's download.
  experimental: { optimizePackageImports: ['radix-ui'] },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;

initOpenNextCloudflareForDev();
