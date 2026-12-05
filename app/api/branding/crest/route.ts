import { NextResponse } from 'next/server';
import { getServerPublicCmsConfig } from '@/lib/server/public-branding';
import { resolveBrandCrestUrl } from '@/lib/branding';

const CREST_MEMORY_TTL_MS = 5 * 60_000;
const MAX_CREST_BYTES = 5 * 1024 * 1024;

let crestBufferCache: {
  sourceUrl: string;
  data: Uint8Array;
  contentType: string;
  cachedAt: number;
} | null = null;

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#781f00" fill-opacity="0.08"/>
  <path d="M32 14L10 24.5L32 35L54 24.5L32 14Z" stroke="#781f00" stroke-width="3" stroke-linejoin="round"/>
  <path d="M18 28.5V41C18 44.5 24.2 48 32 48C39.8 48 46 44.5 46 41V28.5" stroke="#781f00" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M51 26V39" stroke="#781f00" stroke-width="3" stroke-linecap="round"/>
</svg>`;

function fallbackSvgResponse(maxAgeSeconds = 60): NextResponse {
  return new NextResponse(FALLBACK_SVG, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': `public, max-age=${maxAgeSeconds}, stale-while-revalidate=300`,
      'X-Crest-Fallback': '1',
    },
  });
}

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  if (/^fc00:|^fd[0-9a-f]{2}:|^fe80:/i.test(lower)) return true;
  return false;
}

export async function GET(request: Request) {
  try {
    const cms = await getServerPublicCmsConfig();
    const crestUrl = resolveBrandCrestUrl(cms);
    if (!crestUrl) {
      return fallbackSvgResponse(300);
    }

    // Serve local relative path safely via same-origin redirect
    if (crestUrl.startsWith('/') && !crestUrl.startsWith('//')) {
      return NextResponse.redirect(new URL(crestUrl, request.url));
    }

    // Parse data URL directly if admin stored base64 crest
    if (crestUrl.startsWith('data:image/')) {
      const match = crestUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        const mime = match[1];
        const buf = Buffer.from(match[2], 'base64');
        if (buf.byteLength > 0 && buf.byteLength <= MAX_CREST_BYTES) {
          return new NextResponse(new Uint8Array(buf), {
            status: 200,
            headers: {
              'Content-Type': mime,
              'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
            },
          });
        }
      }
      return fallbackSvgResponse(60);
    }

    let parsed: URL;
    try {
      parsed = new URL(crestUrl);
    } catch {
      return fallbackSvgResponse(60);
    }

    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      isBlockedPrivateHost(parsed.hostname)
    ) {
      return fallbackSvgResponse(60);
    }

    const now = Date.now();
    if (
      crestBufferCache &&
      crestBufferCache.sourceUrl === parsed.toString() &&
      now - crestBufferCache.cachedAt < CREST_MEMORY_TTL_MS
    ) {
      return new NextResponse(Buffer.from(crestBufferCache.data), {
        status: 200,
        headers: {
          'Content-Type': crestBufferCache.contentType,
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
        },
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: { Accept: 'image/*,*/*;q=0.8' },
      });
      if (!upstream.ok) {
        throw new Error(`Upstream crest status ${upstream.status}`);
      }
      const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!contentType.startsWith('image/')) {
        throw new Error(`Unsupported crest MIME type: ${contentType}`);
      }
      const arr = await upstream.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > MAX_CREST_BYTES) {
        throw new Error('Crest image exceeds size limits');
      }
      const bytes = new Uint8Array(arr);
      crestBufferCache = {
        sourceUrl: parsed.toString(),
        data: bytes,
        contentType,
        cachedAt: Date.now(),
      };
      return new NextResponse(Buffer.from(bytes), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
        },
      });
    } catch {
      if (crestBufferCache && crestBufferCache.sourceUrl === parsed.toString()) {
        return new NextResponse(Buffer.from(crestBufferCache.data), {
          status: 200,
          headers: {
            'Content-Type': crestBufferCache.contentType,
            'Cache-Control': 'public, max-age=60, stale-while-revalidate=3600',
          },
        });
      }
      return fallbackSvgResponse(60);
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    return fallbackSvgResponse(60);
  }
}
