import { NextResponse } from 'next/server';
import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import { resolveManifestIcons } from '@/lib/branding';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cmsData = await getServerPublicCmsConfig();
  const schoolName =
    cmsData?.schoolName?.trim() ||
    cmsData?.siteTitle?.trim() ||
    DEFAULT_CMS_CONFIG.schoolName;

  const { brandIcon192, icons } = resolveManifestIcons(cmsData);

  const manifest = {
    id: '/teacher/',
    name: `${schoolName} — Teacher Portal`,
    short_name: 'Teacher App',
    description: `Marks entry, class routine, notices, and faculty profile for ${schoolName}`,
    start_url: '/teacher/dashboard',
    scope: '/teacher/',
    display: 'standalone',
    orientation: 'any',
    categories: ['education', 'productivity'],
    background_color: '#ffffff',
    theme_color: '#004f7b',
    icons,
    shortcuts: [
      {
        name: 'Mark Entry',
        short_name: 'Marks',
        description: 'Open examination marks input and subject roster',
        url: '/teacher/dashboard?tab=marks',
        icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Class Routine',
        short_name: 'Routine',
        description: 'View teaching timetable and exam duties',
        url: '/teacher/dashboard?tab=routine',
        icons: [{ src: brandIcon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Notices',
        short_name: 'Notices',
        description: 'Check staff circulars and calendar dates',
        url: '/teacher/dashboard?tab=notices',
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
