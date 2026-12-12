import type { MetadataRoute } from 'next';

/** Lets a phone add Tibay PH to its home screen with the right name, colours and icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tibay PH — Find trusted Filipino builders',
    short_name: 'Tibay PH',
    description: 'Profiles, portfolios and quotations for Filipino construction professionals.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f3ee',
    theme_color: '#0f2a47',
    icons: [
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any', purpose: 'any' },
      { src: '/images/logo.png', type: 'image/png', sizes: '720x720', purpose: 'any' },
    ],
  };
}
