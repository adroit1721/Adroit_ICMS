import crypto from 'node:crypto';
import { Db } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/server/mongodb';
import {
  ensureSettingsDoc,
  SettingsDocument,
  StoredAdminUser,
  StoredTeacher,
} from '@/lib/server/erp-repository';
import {
  SESSION_COOKIE_NAME,
  VerifiedSession,
  verifySessionToken,
} from '@/lib/server/security';

export const HEAD_INSTALL_COOKIE_NAME = 'erp_head_install';
export const HEAD_INSTALL_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const HEAD_INSTALL_TTL_SECONDS = 24 * 60 * 60;

export const HEAD_ROLE_PRESETS = [
  'Head Teacher',
  'Assistant Head Teacher',
  'Principal',
  'Vice Principal',
  'Acting Head Teacher',
] as const;

export interface ExecutiveAccessResult {
  authorized: boolean;
  actorType: 'admin' | 'teacher';
  userId: string;
  displayName: string;
  roleLabel: string;
  isSuperAdmin: boolean;
  sessionRole: string;
}

export function hashHeadInstallToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function generateHeadInstallToken(): { rawToken: string; tokenHash: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  return {
    rawToken,
    tokenHash: hashHeadInstallToken(rawToken),
    expiresAt: new Date(Date.now() + HEAD_INSTALL_TTL_MS).toISOString(),
  };
}

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function isHeadInstallTokenValid(
  rawToken: string | null | undefined,
  settings: Pick<SettingsDocument, 'headAppInstallTokenHash' | 'headAppInstallTokenExpiresAt'> | null
): boolean {
  if (!rawToken || !settings?.headAppInstallTokenHash || !settings?.headAppInstallTokenExpiresAt) {
    return false;
  }
  const expiresMs = Date.parse(settings.headAppInstallTokenExpiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    return false;
  }
  const candidateHash = hashHeadInstallToken(rawToken);
  return safeCompareHex(candidateHash, settings.headAppInstallTokenHash);
}

export function attachHeadInstallCookie(res: NextResponse, rawToken: string, maxAgeSeconds = HEAD_INSTALL_TTL_SECONDS): void {
  res.headers.append(
    'Set-Cookie',
    `${HEAD_INSTALL_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearHeadInstallCookie(res: NextResponse): void {
  res.headers.append(
    'Set-Cookie',
    `${HEAD_INSTALL_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function getVerifiedSessionFromCookieValue(cookieValue?: string | null): VerifiedSession | null {
  if (!cookieValue) return null;
  try {
    return verifySessionToken(decodeURIComponent(cookieValue));
  } catch {
    return verifySessionToken(cookieValue);
  }
}

export async function isSuperAdminLiveFromSession(
  session: VerifiedSession | null,
  db: Db
): Promise<{ ok: boolean; user?: StoredAdminUser }> {
  if (!session || session.portal !== 'admin' || session.role !== 'Admin') {
    return { ok: false };
  }
  const user = await db
    .collection<StoredAdminUser>(COLLECTIONS.ADMIN_USERS)
    .findOne({ id: session.userId });
  if (!user || !user.active || user.role !== 'Admin') {
    return { ok: false };
  }
  return { ok: true, user };
}

export async function isSuperAdminLive(
  req: NextRequest,
  db: Db
): Promise<{ ok: boolean; user?: StoredAdminUser; session: VerifiedSession | null }> {
  const bearer = req.headers.get('authorization');
  let session: VerifiedSession | null = null;
  if (bearer?.startsWith('Bearer ')) {
    session = verifySessionToken(bearer.slice(7).trim());
  }
  if (!session) {
    session = getVerifiedSessionFromCookieValue(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  }
  const check = await isSuperAdminLiveFromSession(session, db);
  return { ...check, session };
}

/**
 * Resolves live executive access from MongoDB / local DB on every request so revoking
 * a teacher's Head of Institute role or suspending an admin takes effect immediately.
 */
export async function resolveExecutiveAccessFromSession(
  session: VerifiedSession | null,
  db: Db
): Promise<ExecutiveAccessResult | null> {
  if (!session) return null;

  if (session.portal === 'admin') {
    const adminUser = await db
      .collection<StoredAdminUser>(COLLECTIONS.ADMIN_USERS)
      .findOne({ id: session.userId });
    if (!adminUser || !adminUser.active) return null;
    if (adminUser.role !== 'Admin' && adminUser.role !== 'Institute Manager') return null;

    return {
      authorized: true,
      actorType: 'admin',
      userId: adminUser.id,
      displayName: adminUser.fullName || adminUser.username,
      roleLabel: adminUser.role === 'Admin' ? 'Super Admin' : 'Institute Manager',
      isSuperAdmin: adminUser.role === 'Admin',
      sessionRole: adminUser.role,
    };
  }

  if (session.portal === 'teacher') {
    const teacher = await db
      .collection<StoredTeacher>(COLLECTIONS.TEACHERS)
      .findOne({ id: session.userId });
    if (!teacher || teacher.isHeadOfInstitution !== true) return null;

    const settings = await ensureSettingsDoc(db);
    const defaultLabel =
      settings.cmsConfig?.principalDesignation?.trim() || 'Head of Institute';

    return {
      authorized: true,
      actorType: 'teacher',
      userId: teacher.id,
      displayName: teacher.name,
      roleLabel: teacher.headRoleLabel?.trim() || teacher.designation?.trim() || defaultLabel,
      isSuperAdmin: false,
      sessionRole: 'Teacher',
    };
  }

  return null;
}

export async function resolveExecutiveAccess(
  req: NextRequest,
  db: Db
): Promise<ExecutiveAccessResult | null> {
  const bearer = req.headers.get('authorization');
  let session: VerifiedSession | null = null;
  if (bearer?.startsWith('Bearer ')) {
    session = verifySessionToken(bearer.slice(7).trim());
  }
  if (!session) {
    session = getVerifiedSessionFromCookieValue(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  }
  return resolveExecutiveAccessFromSession(session, db);
}

export async function hasValidHeadInstallCookie(
  installCookieValue: string | null | undefined,
  db: Db
): Promise<boolean> {
  if (!installCookieValue) return false;
  let decoded = installCookieValue;
  try {
    decoded = decodeURIComponent(installCookieValue);
  } catch {
    // keep raw
  }
  const settings = await ensureSettingsDoc(db);
  return isHeadInstallTokenValid(decoded, settings);
}
