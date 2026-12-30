import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import {
  attachHeadInstallCookie,
  clearHeadInstallCookie,
  isHeadInstallTokenValid,
} from '@/lib/server/head-access';

export const dynamic = 'force-dynamic';

/**
 * Validates the short-lived private install token, sets an HttpOnly cookie so the
 * browser can fetch the auth-gated manifest during PWA installation, and strips
 * the token from the URL bar via redirect to /head-of-institute.
 */
export async function GET(req: NextRequest) {
  const token = (req.nextUrl.searchParams.get('token') || '').trim();
  const redirectUrl = new URL('/head-of-institute', req.url);

  try {
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    if (!isHeadInstallTokenValid(token, settings)) {
      const notFoundRes = new NextResponse('Not Found', { status: 404 });
      clearHeadInstallCookie(notFoundRes);
      return notFoundRes;
    }

    const expiresMs = Date.parse(settings.headAppInstallTokenExpiresAt || '');
    const remainingSec = Math.max(60, Math.floor((expiresMs - Date.now()) / 1000));
    const res = NextResponse.redirect(redirectUrl, { status: 302 });
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('Referrer-Policy', 'no-referrer');
    attachHeadInstallCookie(res, token, remainingSec);
    return res;
  } catch {
    return new NextResponse('Not Found', { status: 404 });
  }
}
