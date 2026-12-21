import type { Metadata, Viewport } from 'next';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import './globals.css';
import { ServiceWorker } from '@/components/sw-register';

export const metadata: Metadata = { title: 'Terravi Farms', description: 'Terravi Farms Management System' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b6b45' };
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
