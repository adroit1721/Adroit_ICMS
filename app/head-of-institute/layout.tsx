import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import {
  inferIconMimeType,
  resolveAppleTouchIconUrl,
  resolveBrandFaviconUrl,
} from '@/lib/branding';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';
import { getDb } from '@/lib/server/mongodb';
import { SESSION_COOKIE_NAME } from '@/lib/server/security';
import {
  getVerifiedSessionFromCookieValue,
  hasValidHeadInstallCookie,
  HEAD_INSTALL_COOKIE_NAME,
  resolveExecutiveAccessFromSession,
} from '@/lib/server/head-access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  let allowManifest = false;
  try {
    const db = await getDb();
    const session = getVerifiedSessionFromCookieValue(cookieStore.get(SESSION_COOKIE_NAME)?.value);
    const access = await resolveExecutiveAccessFromSession(session, db);
    if (access) {
      allowManifest = true;
    } else {
      allowManifest = await hasValidHeadInstallCookie(
        cookieStore.get(HEAD_INSTALL_COOKIE_NAME)?.value,
        db
      );
    }
  } catch {
    allowManifest = false;
  }

  const cms = await getServerPublicCmsConfig();
  const schoolName =
    cms?.schoolName?.trim() ||
    cms?.siteTitle?.trim() ||
    DEFAULT_CMS_CONFIG.schoolName;
  const favicon32 = resolveBrandFaviconUrl(cms, 32) || '/favicon.ico';
  const mime32 = inferIconMimeType(favicon32);
  const appleIconUrl = resolveAppleTouchIconUrl(cms);

  return {
    title: `${schoolName} — Head of Institute`,
    description: `Private executive portal for ${schoolName}`,
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
    ...(allowManifest
      ? {
          manifest: '/head-of-institute/manifest.webmanifest',
          appleWebApp: {
            capable: true,
            statusBarStyle: 'default',
            title: 'Head of Institute',
          },
        }
      : {}),
    icons: {
      icon: [{ url: favicon32, sizes: '32x32', ...(mime32 ? { type: mime32 } : {}) }],
      shortcut: favicon32,
      apple: appleIconUrl,
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#004f7b',
  width: 'device-width',
  initialScale: 1,
};

export default function HeadOfInstituteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
