import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'web-push'],
  outputFileTracingExcludes: { '/*': ['./node_modules/@electric-sql/**', './docs/**'] }, // only used on your own computer
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'geolocation=(self), screen-wake-lock=(self), camera=(), microphone=()' },
      ],
    },
  ],
};

export default config;
