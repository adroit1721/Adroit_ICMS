import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/server/mongodb';
import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import { resolveManifestIcons } from '@/lib/branding';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';
import {
  hasValidHeadInstallCookie,
  HEAD_INSTALL_COOKIE_NAME,
  resolveExecutiveAccess,
} from '@/lib/server/head-access';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const db = await getDb();
    const access = await resolveExecutiveAccess(req, db);
    const validInstallCookie = access
      ? true
      : await hasValidHeadInstallCookie(req.cookies.get(HEAD_INSTALL_COOKIE_NAME)?.value, db);

    if (!access && !validInstallCookie) {
      return new NextResponse('Not Found', { status: 404 });
    }

    const cmsData = await getServerPublicCmsConfig();
    const schoolName =
      cmsData?.schoolName?.trim() ||
      cmsData?.siteTitle?.trim() ||
      DEFAULT_CMS_CONFIG.schoolName;
    const { brandIcon192, icons } = resolveManifestIcons(cmsData);

    const manifest = {
      id: '/head-of-institute/',
      name: `${schoolName} — Head of Institute`,
      short_name: 'Head App',
      description: `Private executive overview, attendance pulse, fee summary, and approvals for ${schoolName}`,
      start_url: '/head-of-institute',
      scope: '/head-of-institute/',
      display: 'standalone',
      orientation: 'any',
      background_color: '#f8fafc',
      theme_color: '#004f7b',
      icons,
      shortcuts: [
        {
          name: 'Approvals Inbox',
          short_name: 'Approvals',
          url: '/head-of-institute?tab=approvals',
          icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
        },
        {
          name: "Today's Attendance",
          short_name: 'Attendance',
          url: '/head-of-institute?tab=attendance',
          icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
        },
      ],
    };

    return NextResponse.json(manifest, {
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'no-store, private',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch {
    return new NextResponse('Not Found', { status: 404 });
  }
}
