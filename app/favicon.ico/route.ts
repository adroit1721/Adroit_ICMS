import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';
import { inferIconMimeType, resolveBrandFaviconUrl } from '@/lib/branding';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cms = await getServerPublicCmsConfig();
    const resolved = resolveBrandFaviconUrl(cms, 48);

    if (resolved) {
      if (resolved.startsWith('https://res.cloudinary.com/')) {
        const upstream = await fetch(resolved, {
          next: { revalidate: 300 },
        });
        if (upstream.ok) {
          const buf = await upstream.arrayBuffer();
          const contentType =
            upstream.headers.get('content-type') ||
            inferIconMimeType(resolved) ||
            'image/png';
          return new NextResponse(buf, {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Cache-Control': 'public, max-age=300, must-revalidate',
            },
          });
        }
      } else if (resolved.startsWith('https://') || resolved.startsWith('http://')) {
        return NextResponse.redirect(resolved, 307);
      }
    }
  } catch {
    // Fall through cleanly to local SVG fallback
  }

  try {
    const fallbackSvg = await readFile(path.join(process.cwd(), 'public', 'icon.svg'));
    return new NextResponse(fallbackSvg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml',
        'Cache-Control': 'public, max-age=300, must-revalidate',
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
