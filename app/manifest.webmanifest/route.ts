import { NextResponse } from 'next/server';
import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import { resolveManifestIcons } from '@/lib/branding';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cmsData = await getServerPublicCmsConfig();

  const appName =
    cmsData?.schoolName?.trim() ||
    cmsData?.siteTitle?.trim() ||
    DEFAULT_CMS_CONFIG.schoolName;
  const shortName = appName.slice(0, 12) || 'School';
  const motto = cmsData?.motto?.trim();
  const description = motto ? `${appName} — ${motto}` : appName;

  const { brandIcon192, icons } = resolveManifestIcons(cmsData);

  const manifest = {
    id: '/',
    name: appName,
    short_name: shortName,
    description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    categories: ['education', 'productivity'],
    background_color: '#0f172a',
    theme_color: '#0f172a',
    icons,
    shortcuts: [
      {
        name: 'Teacher Portal',
        short_name: 'Teacher',
        description: 'Open Teacher mark entry, routine, and profile workspace',
        url: '/teacher/dashboard',
        icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Student Portal',
        short_name: 'Student',
        description: 'Open Student results, fee receipts, and profile portal',
        url: '/student/portal',
        icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Admin Console',
        short_name: 'Admin',
        description: 'Open Institutional ERP Admin Dashboard',
        url: '/custom/admin',
        icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
      },
    ],
  };

  return NextResponse.json(manifest, {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
