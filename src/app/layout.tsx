import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

const jost = localFont({ src: './fonts/jost.woff2', weight: '100 900', variable: '--font-jost' });

export const metadata: Metadata = {
  metadataBase: new URL('https://campuscruise-ten.vercel.app'),
  title: { default: 'CampusCruise', template: '%s | CampusCruise' },
  description: 'Bike rides to and from campus with verified UIU students.',
  openGraph: { title: 'CampusCruise', description: 'Share a bike to campus with verified UIU students.', images: '/icon-512.png' },
  appleWebApp: { title: 'CampusCruise', statusBarStyle: 'default' },
};
export const viewport: Viewport = { themeColor: '#c4e1ea', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={jost.variable}><body><Providers>{children}</Providers></body></html>;
}
