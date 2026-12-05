import type { Metadata, Viewport } from 'next';
import './globals.css';
import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import {
  inferIconMimeType,
  resolveAppleTouchIconUrl,
  resolveBrandFaviconUrl,
} from '@/lib/branding';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';
import { PWARegister } from '@/components/common/PWARegister';
import { ERPBrandingHydrator } from '@/components/common/ERPBrandingHydrator';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const cms = await getServerPublicCmsConfig();

  const schoolName = cms?.schoolName?.trim() || DEFAULT_CMS_CONFIG.schoolName;
  const title = cms?.siteTitle?.trim() || schoolName || DEFAULT_CMS_CONFIG.siteTitle;
  const motto = cms?.motto?.trim() || DEFAULT_CMS_CONFIG.motto;
  const description = motto ? `${schoolName} — ${motto}` : schoolName;

  const favicon32 = resolveBrandFaviconUrl(cms, 32) || '/favicon.ico';
  const favicon64 = resolveBrandFaviconUrl(cms, 64) || '/favicon.ico';
  const mime32 = inferIconMimeType(favicon32);
  const mime64 = inferIconMimeType(favicon64);
  const appleIconUrl = resolveAppleTouchIconUrl(cms);

  return {
    title,
    description,
    manifest: '/manifest.webmanifest',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'default',
      title: schoolName.slice(0, 12) || 'School',
    },
    icons: {
      icon: [
        { url: favicon32, sizes: '32x32', ...(mime32 ? { type: mime32 } : {}) },
        { url: favicon64, sizes: '64x64', ...(mime64 ? { type: mime64 } : {}) },
      ],
      shortcut: favicon32,
      apple: appleIconUrl,
    },
    openGraph: {
      title,
      description,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#0f172a',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialCmsConfig = await getServerPublicCmsConfig();

  return (
    <html lang="en" className="h-full scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700;800&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=Crimson+Pro:ital,wght@0,400;0,500;0,600;0,700;1,400&family=DM+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Inter:wght@400;500;600;700&family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Manrope:wght@400;500;600;700;800&family=Outfit:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,500;0,600;0,700;0,800;1,500&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..24,400..600,0..1,0&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full bg-background font-body-md text-on-surface antialiased selection:bg-primary-fixed selection:text-on-primary-fixed" suppressHydrationWarning>
        <ERPBrandingHydrator initialCmsConfig={initialCmsConfig}>
          <PWARegister />
          {children}
        </ERPBrandingHydrator>
      </body>
    </html>
  );
}
