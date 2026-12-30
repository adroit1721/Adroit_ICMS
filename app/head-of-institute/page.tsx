import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import { SESSION_COOKIE_NAME } from '@/lib/server/security';
import {
  getVerifiedSessionFromCookieValue,
  hasValidHeadInstallCookie,
  HEAD_INSTALL_COOKIE_NAME,
  resolveExecutiveAccessFromSession,
} from '@/lib/server/head-access';
import HeadOfInstituteClient from '@/components/head/HeadOfInstituteClient';

export const dynamic = 'force-dynamic';

export default async function HeadOfInstitutePage() {
  const cookieStore = await cookies();
  const db = await getDb();
  const settings = await ensureSettingsDoc(db);
  const schoolName = settings.cmsConfig?.schoolName?.trim() || 'Institute ERP';

  const session = getVerifiedSessionFromCookieValue(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const access = await resolveExecutiveAccessFromSession(session, db);

  if (access) {
    return (
      <HeadOfInstituteClient
        mode="dashboard"
        schoolName={schoolName}
        initialActor={{
          actorType: access.actorType,
          displayName: access.displayName,
          roleLabel: access.roleLabel,
          isSuperAdmin: access.isSuperAdmin,
        }}
      />
    );
  }

  // Only allow unauthenticated visitors who came from a valid, active 24h private install link
  const validInstall = await hasValidHeadInstallCookie(
    cookieStore.get(HEAD_INSTALL_COOKIE_NAME)?.value,
    db
  );
  if (validInstall) {
    return <HeadOfInstituteClient mode="signin" schoolName={schoolName} />;
  }

  notFound();
}
