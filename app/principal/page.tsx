import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/lib/server/mongodb';
import { SESSION_COOKIE_NAME } from '@/lib/server/security';
import {
  getVerifiedSessionFromCookieValue,
  resolveExecutiveAccessFromSession,
} from '@/lib/server/head-access';

export const dynamic = 'force-dynamic';

export default async function LegacyPrincipalRedirectPage() {
  const cookieStore = await cookies();
  const db = await getDb();
  const session = getVerifiedSessionFromCookieValue(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const access = await resolveExecutiveAccessFromSession(session, db);
  if (access) {
    redirect('/head-of-institute');
  }
  notFound();
}
