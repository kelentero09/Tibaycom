import type { MetadataRoute } from 'next';

/** Lets a phone add Tibay to its home screen with the right name, colours and icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tibay — Find trusted Filipino builders',
    short_name: 'Tibay',
    description: 'Profiles, portfolios and quotations for Filipino construction professionals.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f3ee',
    theme_color: '#0f2a47',
    icons: [{ src: '/icon.svg', type: 'image/svg+xml', sizes: 'any', purpose: 'any' }],
  };
}
