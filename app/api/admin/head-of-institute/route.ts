import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import { assertTrustedOrigin, sanitizeMongoInput } from '@/lib/server/security';
import { writeAuditLog } from '@/lib/server/audit-log';
import { ensureSettingsDoc, StoredTeacher } from '@/lib/server/erp-repository';
import {
  generateHeadInstallToken,
  HEAD_ROLE_PRESETS,
  isSuperAdminLive,
} from '@/lib/server/head-access';

export async function GET(req: NextRequest) {
  try {
    const db = await getDb();
    const auth = await isSuperAdminLive(req, db);
    if (!auth.ok) {
      return NextResponse.json(
        { ok: false, error: 'Only Super Admin can manage Head of Institute assignments.' },
        { status: 403 }
      );
    }

    const [teachers, settings] = await Promise.all([
      db
        .collection<StoredTeacher>(COLLECTIONS.TEACHERS)
        .find(
          {},
          {
            projection: {
              _id: 0,
              id: 1,
              name: 1,
              employeeId: 1,
              designation: 1,
              department: 1,
              avatarUrl: 1,
              isHeadOfInstitution: 1,
              headRoleLabel: 1,
              headAssignedAt: 1,
              headAssignedBy: 1,
            },
          }
        )
        .sort({ name: 1 })
        .toArray(),
      ensureSettingsDoc(db),
    ]);

    const expiresAt = settings.headAppInstallTokenExpiresAt || null;
    const isLinkActive = Boolean(
      settings.headAppInstallTokenHash &&
        expiresAt &&
        Number.isFinite(Date.parse(expiresAt)) &&
        Date.parse(expiresAt) > Date.now()
    );

    return NextResponse.json({
      ok: true,
      rolePresets: HEAD_ROLE_PRESETS,
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        employeeId: t.employeeId || '',
        designation: t.designation || '',
        department: t.department || '',
        avatarUrl: t.avatarUrl || '',
        isHeadOfInstitution: t.isHeadOfInstitution === true,
        headRoleLabel: t.headRoleLabel || '',
        headAssignedAt: t.headAssignedAt || '',
        headAssignedBy: t.headAssignedBy || '',
      })),
      installLinkStatus: {
        active: isLinkActive,
        expiresAt: isLinkActive ? expiresAt : null,
        createdAt: isLinkActive ? settings.headAppInstallCreatedAt || null : null,
        createdBy: isLinkActive ? settings.headAppInstallCreatedBy || null : null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unable to load Head of Institute settings.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Untrusted request origin.' }, { status: 403 });
  }

  try {
    const db = await getDb();
    const auth = await isSuperAdminLive(req, db);
    if (!auth.ok || !auth.user || !auth.session) {
      return NextResponse.json(
        { ok: false, error: 'Only Super Admin can assign, revoke, or manage the Head of Institute app.' },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      action?: string;
      teacherId?: string;
      headRoleLabel?: string;
    };
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    if (action === 'assign') {
      const teacherId = typeof body.teacherId === 'string' ? body.teacherId.trim() : '';
      if (!teacherId) {
        return NextResponse.json({ ok: false, error: 'Please select a teacher.' }, { status: 400 });
      }

      const teachersCol = db.collection<StoredTeacher>(COLLECTIONS.TEACHERS);
      const teacher = await teachersCol.findOne({ id: teacherId });
      if (!teacher) {
        return NextResponse.json({ ok: false, error: 'Teacher profile not found.' }, { status: 404 });
      }

      const labelRaw = typeof body.headRoleLabel === 'string' ? body.headRoleLabel.trim() : '';
      const headRoleLabel = (labelRaw || teacher.designation?.trim() || 'Head of Institute').slice(0, 60);
      const now = new Date().toISOString();
      const actorName = auth.user.fullName || auth.user.username;

      await teachersCol.updateOne(
        { id: teacherId },
        {
          $set: {
            isHeadOfInstitution: true,
            headRoleLabel,
            headAssignedAt: now,
            headAssignedBy: actorName,
            updatedAt: now,
          },
        }
      );

      await writeAuditLog(db, {
        req,
        session: auth.session,
        action: 'head_of_institute.assigned',
        targetType: 'teacher',
        targetId: teacher.id,
        summary: `Super Admin "${actorName}" granted Head of Institute (${headRoleLabel}) to "${teacher.name}"`,
        metadata: { headRoleLabel },
      });

      const syncVersion = await bumpSyncVersion(db, 'teachers');
      return NextResponse.json({
        ok: true,
        message: `${teacher.name} now has Head of Institute access (${headRoleLabel}) using their existing Teacher login.`,
        syncVersion,
      });
    }

    if (action === 'revoke') {
      const teacherId = typeof body.teacherId === 'string' ? body.teacherId.trim() : '';
      if (!teacherId) {
        return NextResponse.json({ ok: false, error: 'Teacher ID is required.' }, { status: 400 });
      }

      const teachersCol = db.collection<StoredTeacher>(COLLECTIONS.TEACHERS);
      const teacher = await teachersCol.findOne({ id: teacherId });
      if (!teacher) {
        return NextResponse.json({ ok: false, error: 'Teacher profile not found.' }, { status: 404 });
      }

      const now = new Date().toISOString();
      const actorName = auth.user.fullName || auth.user.username;

      await teachersCol.updateOne(
        { id: teacherId },
        {
          $set: {
            isHeadOfInstitution: false,
            updatedAt: now,
          },
          $unset: {
            headRoleLabel: '',
            headAssignedAt: '',
            headAssignedBy: '',
          },
        }
      );

      await writeAuditLog(db, {
        req,
        session: auth.session,
        action: 'head_of_institute.revoked',
        targetType: 'teacher',
        targetId: teacher.id,
        summary: `Super Admin "${actorName}" revoked Head of Institute access from "${teacher.name}"`,
      });

      const syncVersion = await bumpSyncVersion(db, 'teachers');
      return NextResponse.json({
        ok: true,
        message: `Revoked Head of Institute access from ${teacher.name}. Takes effect immediately.`,
        syncVersion,
      });
    }

    if (action === 'generate_install_link') {
      await ensureSettingsDoc(db);
      const { rawToken, tokenHash, expiresAt } = generateHeadInstallToken();
      const now = new Date().toISOString();
      const actorName = auth.user.fullName || auth.user.username;

      await db.collection(COLLECTIONS.SETTINGS).updateOne(
        { _id: 'global' as unknown as never },
        {
          $set: {
            headAppInstallTokenHash: tokenHash,
            headAppInstallTokenExpiresAt: expiresAt,
            headAppInstallCreatedBy: actorName,
            headAppInstallCreatedAt: now,
            updatedAt: now,
          },
        }
      );

      await writeAuditLog(db, {
        req,
        session: auth.session,
        action: 'head_of_institute.install_link_generated',
        targetType: 'settings',
        targetId: 'global',
        summary: `Super Admin "${actorName}" generated a 24-hour private Head of Institute install link`,
        metadata: { expiresAt },
      });

      const installPath = `/api/head-of-institute/install?token=${encodeURIComponent(rawToken)}`;
      return NextResponse.json({
        ok: true,
        installPath,
        expiresAt,
        createdAt: now,
        createdBy: actorName,
        message: 'Generated a 24-hour private install link. Share only with assigned Head of Institute staff.',
      });
    }

    if (action === 'revoke_install_link') {
      await ensureSettingsDoc(db);
      const now = new Date().toISOString();
      const actorName = auth.user.fullName || auth.user.username;

      await db.collection(COLLECTIONS.SETTINGS).updateOne(
        { _id: 'global' as unknown as never },
        {
          $unset: {
            headAppInstallTokenHash: '',
            headAppInstallTokenExpiresAt: '',
            headAppInstallCreatedBy: '',
            headAppInstallCreatedAt: '',
          },
          $set: { updatedAt: now },
        }
      );

      await writeAuditLog(db, {
        req,
        session: auth.session,
        action: 'head_of_institute.install_link_revoked',
        targetType: 'settings',
        targetId: 'global',
        summary: `Super Admin "${actorName}" revoked the private Head of Institute install link`,
      });

      return NextResponse.json({
        ok: true,
        message: 'All previous private install links have been invalidated immediately.',
      });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unable to update Head of Institute settings.' },
      { status: 500 }
    );
  }
}
