import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import { assertTrustedOrigin, sanitizeMongoInput } from '@/lib/server/security';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  enumerateDates,
  getHolidayStatusForDate,
  getTodayDateBD,
  normalizeGroupKey,
  normalizeSectionKey,
  normalizeShift,
} from '@/lib/server/attendance-policy';
import { ensureSettingsDoc, StoredStudent } from '@/lib/server/erp-repository';
import { resolveExecutiveAccess } from '@/lib/server/head-access';
import {
  AcademicEvent,
  AttendanceEntry,
  AttendanceRecord,
  LeaveRequest,
  Notice,
} from '@/lib/types';

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ ok: false, error: 'Untrusted request origin.' }, { status: 403 });
  }

  try {
    const db = await getDb();
    const access = await resolveExecutiveAccess(req, db);
    if (!access) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized Head of Institute action.' },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as Record<string, unknown>;
    const actionType = typeof body.actionType === 'string' ? body.actionType.trim() : '';

    if (actionType === 'review_leave') {
      const leaveId = typeof body.leaveId === 'string' ? body.leaveId.trim() : '';
      const status = body.status === 'approved' || body.status === 'rejected' ? body.status : null;
      const rejectionReason =
        typeof body.rejectionReason === 'string' ? body.rejectionReason.trim().slice(0, 300) : '';

      if (!leaveId || !status) {
        return NextResponse.json(
          { ok: false, error: 'Valid leaveId and decision (approved/rejected) are required.' },
          { status: 400 }
        );
      }

      const leaveCol = db.collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS);
      const leaveReq = await leaveCol.findOne({ id: leaveId });
      if (!leaveReq) {
        return NextResponse.json({ ok: false, error: 'Leave request not found.' }, { status: 404 });
      }
      if (leaveReq.status !== 'pending') {
        return NextResponse.json(
          { ok: false, error: `Leave request is already ${leaveReq.status}.` },
          { status: 409 }
        );
      }

      const now = new Date().toISOString();
      await leaveCol.updateOne(
        { id: leaveId },
        {
          $set: {
            status,
            reviewRemark: status === 'rejected' ? rejectionReason : 'Approved by Head of Institute',
            reviewedBy: access.displayName,
            reviewedById: access.userId,
            reviewedRole: access.roleLabel,
            reviewedAt: now,
            updatedAt: now,
          },
        }
      );

      let syncedWorkingDays = 0;
      if (status === 'approved' && leaveReq.studentId && leaveReq.startDate && leaveReq.endDate) {
        const [settings, events, student] = await Promise.all([
          ensureSettingsDoc(db),
          db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({}, { projection: { _id: 0 } }).toArray(),
          db.collection<StoredStudent>(COLLECTIONS.STUDENTS).findOne({ id: leaveReq.studentId }),
        ]);

        if (student && student.className) {
          const attCol = db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS);
          const dates = enumerateDates(leaveReq.startDate, leaveReq.endDate, 60);
          const groupKey = normalizeGroupKey(student.group);
          const sectionKey = normalizeSectionKey(student.sectionName);
          const shiftKey = normalizeShift(student.shift);

          for (const dateStr of dates) {
            const holiday = getHolidayStatusForDate(
              events,
              settings.instituteRules,
              dateStr,
              student.className
            );
            if (holiday.isHoliday || holiday.isOffDay) continue;

            const query = {
              date: dateStr,
              className: student.className,
              group: groupKey,
              sectionName: sectionKey,
              shift: shiftKey,
              periodKey: 'DAY',
            };
            const existing = await attCol.findOne(query);
            if (!existing) continue;

            const entries: AttendanceEntry[] = Array.isArray(existing.entries) ? [...existing.entries] : [];
            const idx = entries.findIndex((e) => e.studentId === student.id);
            const leaveEntry: AttendanceEntry = {
              studentId: student.id,
              rollNumber: String(student.rollNumber ?? ''),
              fullName: student.fullName,
              status: 'LV',
              remark: `Approved Leave: ${leaveReq.reason || ''}`.trim().slice(0, 140),
              leaveRequestId: leaveReq.id,
            };
            if (idx >= 0) {
              entries[idx] = { ...entries[idx], ...leaveEntry };
            } else {
              entries.push(leaveEntry);
            }

            const summary = {
              present: entries.filter((e) => e.status === 'P').length,
              absent: entries.filter((e) => e.status === 'A').length,
              late: entries.filter((e) => e.status === 'L').length,
              leave: entries.filter((e) => e.status === 'LV').length,
              total: entries.length,
            };
            await attCol.updateOne(query, { $set: { entries, summary, updatedAt: now } });
            syncedWorkingDays += 1;
          }
        }
      }

      await writeAuditLog(db, {
        req,
        action: `head_of_institute.leave_${status}`,
        targetType: 'leave_request',
        targetId: leaveReq.id,
        summary: `${access.roleLabel} "${access.displayName}" ${status} leave request for "${leaveReq.studentName}"`,
        actorOverride: {
          portal: access.actorType,
          id: access.userId,
          name: access.displayName,
          role: access.roleLabel,
        },
        metadata: { syncedWorkingDays },
      });

      await bumpSyncVersion(db, 'attendance');
      return NextResponse.json({
        ok: true,
        message:
          status === 'approved'
            ? `Leave approved${syncedWorkingDays > 0 ? ` and synced to ${syncedWorkingDays} working-day sheet(s)` : ''}.`
            : 'Leave request rejected.',
      });
    }

    if (actionType === 'broadcast_notice') {
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const content = typeof body.content === 'string' ? body.content.trim().slice(0, 2000) : '';
      const badgeRaw = typeof body.badge === 'string' ? body.badge.trim() : 'Notice';
      const badge: Notice['badge'] =
        badgeRaw === 'New' || badgeRaw === 'Exam' || badgeRaw === 'Results' ? badgeRaw : 'Notice';
      const categoryRaw = typeof body.category === 'string' ? body.category.trim() : 'all';
      const category: Notice['category'] =
        categoryRaw === 'academic' || categoryRaw === 'admissions' || categoryRaw === 'examinations'
          ? categoryRaw
          : 'all';

      if (!title || !content) {
        return NextResponse.json(
          { ok: false, error: 'Notice title and content are required.' },
          { status: 400 }
        );
      }

      const noticeDoc: Notice = {
        id: `notice-${crypto.randomBytes(6).toString('hex')}`,
        title,
        category,
        publishDate: getTodayDateBD(),
        badge,
        description: content,
      };
      await db.collection<Notice>(COLLECTIONS.NOTICES).insertOne(noticeDoc);

      await writeAuditLog(db, {
        req,
        action: 'head_of_institute.notice_published',
        targetType: 'notice',
        targetId: noticeDoc.id,
        summary: `${access.roleLabel} "${access.displayName}" published notice "${title}"`,
        actorOverride: {
          portal: access.actorType,
          id: access.userId,
          name: access.displayName,
          role: access.roleLabel,
        },
      });

      await bumpSyncVersion(db, 'notices');
      return NextResponse.json({
        ok: true,
        message: 'Notice published across the institute.',
      });
    }

    return NextResponse.json({ ok: false, error: 'Unknown executive action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Action failed.' },
      { status: 500 }
    );
  }
}
