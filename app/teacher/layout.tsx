import type { Metadata, Viewport } from 'next';
import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import {
  inferIconMimeType,
  resolveAppleTouchIconUrl,
  resolveBrandFaviconUrl,
} from '@/lib/branding';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const cms = await getServerPublicCmsConfig();
  const schoolName =
    cms?.schoolName?.trim() ||
    cms?.siteTitle?.trim() ||
    DEFAULT_CMS_CONFIG.schoolName;
  const title = `${schoolName} — Teacher Portal`;
  const description = `Marks entry, class routine, notices, and faculty profile for ${schoolName}`;

  const favicon32 = resolveBrandFaviconUrl(cms, 32) || '/favicon.ico';
  const favicon64 = resolveBrandFaviconUrl(cms, 64) || '/favicon.ico';
  const mime32 = inferIconMimeType(favicon32);
  const mime64 = inferIconMimeType(favicon64);
  const appleIconUrl = resolveAppleTouchIconUrl(cms);

  return {
    title,
    description,
    manifest: '/teacher/manifest.webmanifest',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'default',
      title: 'Teacher App',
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
  };
}

export const viewport: Viewport = {
  themeColor: '#004f7b',
  width: 'device-width',
  initialScale: 1,
};

export default function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
