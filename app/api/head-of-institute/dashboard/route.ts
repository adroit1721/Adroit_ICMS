import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import { getTodayDateBD } from '@/lib/server/attendance-policy';
import { resolveExecutiveAccess } from '@/lib/server/head-access';
import {
  AdmissionApplication,
  AttendanceRecord,
  LeaveRequest,
  Notice,
  PaymentTransaction,
  StudentInvoice,
} from '@/lib/types';
import { AuditLogEntry } from '@/lib/server/audit-log';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const db = await getDb();
    const access = await resolveExecutiveAccess(req, db);
    if (!access) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized Head of Institute access.' },
        { status: 403 }
      );
    }

    const todayStr = getTodayDateBD();
    const currentMonthPrefix = todayStr.slice(0, 7);

    const [
      settings,
      totalStudents,
      todayAttendanceDocs,
      invoices,
      transactions,
      pendingLeaves,
      pendingAdmissions,
      recentNotices,
      recentAuditLogs,
    ] = await Promise.all([
      ensureSettingsDoc(db),
      db.collection(COLLECTIONS.STUDENTS).countDocuments({ status: 'Active' }),
      db
        .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
        .find({ date: todayStr }, { projection: { _id: 0 } })
        .toArray(),
      db
        .collection<StudentInvoice>(COLLECTIONS.INVOICES)
        .find({}, { projection: { _id: 0, id: 1, totalPayable: 1, paidAmount: 1, waiverTotal: 1 } })
        .toArray(),
      db
        .collection<PaymentTransaction>(COLLECTIONS.PAYMENT_TRANSACTIONS)
        .find({}, { projection: { _id: 0, invoiceId: 1, kind: 1, reversesKind: 1, amount: 1, recordedDate: 1 } })
        .toArray(),
      db
        .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
        .find({ status: 'pending' }, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .toArray(),
      db
        .collection<AdmissionApplication>(COLLECTIONS.ADMISSIONS)
        .find({ status: { $in: ['Pending', 'Under Review'] } }, { projection: { _id: 0 } })
        .sort({ appliedTime: -1 })
        .limit(20)
        .toArray(),
      db
        .collection<Notice>(COLLECTIONS.NOTICES)
        .find({}, { projection: { _id: 0 } })
        .sort({ publishDate: -1 })
        .limit(10)
        .toArray(),
      db
        .collection<AuditLogEntry>(COLLECTIONS.AUDIT_LOGS)
        .find({}, { projection: { _id: 0 } })
        .sort({ timestamp: -1 })
        .limit(20)
        .toArray(),
    ]);

    // Roll up student attendance across day-wise & period-wise records (deduplicated per student using first/day status)
    const studentDayStatus = new Map<string, 'P' | 'A' | 'L' | 'LV'>();
    const sheetBreakdownMap = new Map<
      string,
      {
        className: string;
        sectionName: string;
        shift: string;
        present: number;
        absent: number;
        late: number;
        leave: number;
        total: number;
      }
    >();

    // Prefer DAY sheets before period sheets so day-wise sheets take precedence
    const orderedSheets = [...todayAttendanceDocs].sort((a, b) => {
      const aDay = (a.periodKey || 'DAY') === 'DAY' ? 0 : 1;
      const bDay = (b.periodKey || 'DAY') === 'DAY' ? 0 : 1;
      return aDay - bDay;
    });

    for (const sheet of orderedSheets) {
      const entries = Array.isArray(sheet.entries) ? sheet.entries : [];
      const bucketKey = `${sheet.className}|${sheet.sectionName}|${sheet.shift}`;
      let b = sheetBreakdownMap.get(bucketKey);
      if (!b) {
        b = {
          className: sheet.className,
          sectionName: sheet.sectionName,
          shift: sheet.shift,
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
          total: 0,
        };
        sheetBreakdownMap.set(bucketKey, b);
      }

      for (const entry of entries) {
        if (!entry?.studentId || studentDayStatus.has(entry.studentId)) continue;
        const status = entry.status;
        if (status === 'P' || status === 'A' || status === 'L' || status === 'LV') {
          studentDayStatus.set(entry.studentId, status);
          b.total += 1;
          if (status === 'P') b.present += 1;
          else if (status === 'A') b.absent += 1;
          else if (status === 'L') b.late += 1;
          else if (status === 'LV') b.leave += 1;
        }
      }
    }

    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    for (const st of studentDayStatus.values()) {
      if (st === 'P') presentCount += 1;
      else if (st === 'A') absentCount += 1;
      else if (st === 'L') lateCount += 1;
      else if (st === 'LV') leaveCount += 1;
    }
    const markedTotal = studentDayStatus.size;
    const attendancePercentage =
      markedTotal > 0 ? Math.round(((presentCount + lateCount) / markedTotal) * 100) : 0;

    // Authoritative finance summary combining net invoices and immutable payment_transactions
    let totalInvoiced = 0;
    let totalWaived = 0;
    for (const inv of invoices) {
      // Note: inv.totalPayable is already NET of waivers (grossPayable - waiverTotal)
      totalInvoiced += Number(inv.totalPayable || 0);
      totalWaived += Number(inv.waiverTotal || 0);
    }

    const ledgerPaidByInvoice = new Map<string, number>();
    let todayCollected = 0;
    let monthCollected = 0;
    for (const tx of transactions) {
      const amt = Number(tx.amount || 0);
      if (!Number.isFinite(amt) || amt <= 0) continue;
      const recordedDate = String(tx.recordedDate || '');
      let cashDelta = 0;
      if (tx.kind === 'payment') cashDelta = amt;
      else if (tx.kind === 'reversal' && tx.reversesKind === 'payment') cashDelta = -amt;

      if (cashDelta !== 0) {
        if (tx.invoiceId) {
          ledgerPaidByInvoice.set(
            tx.invoiceId,
            (ledgerPaidByInvoice.get(tx.invoiceId) || 0) + cashDelta
          );
        }
        if (recordedDate.startsWith(todayStr)) todayCollected += cashDelta;
        if (recordedDate.startsWith(currentMonthPrefix)) monthCollected += cashDelta;
      }
    }

    // Per-invoice reconciliation: trust immutable ledger rows (even after reversals);
    // fall back to inv.paidAmount only for legacy pre-ledger invoices without transactions.
    let totalCollected = 0;
    for (const inv of invoices) {
      if (inv.id && ledgerPaidByInvoice.has(inv.id)) {
        totalCollected += Math.max(0, ledgerPaidByInvoice.get(inv.id) || 0);
      } else {
        totalCollected += Math.max(0, Number(inv.paidAmount || 0));
      }
    }
    const totalOutstanding = Math.max(0, Math.round((totalInvoiced - totalCollected) * 100) / 100);

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      todayDateBD: todayStr,
      schoolName: settings.cmsConfig?.schoolName || 'Institute ERP',
      actor: {
        actorType: access.actorType,
        displayName: access.displayName,
        roleLabel: access.roleLabel,
        isSuperAdmin: access.isSuperAdmin,
      },
      metrics: {
        totalStudents,
        attendance: {
          markedTotal,
          presentCount,
          absentCount,
          lateCount,
          leaveCount,
          attendancePercentage,
          sheetsSubmittedToday: todayAttendanceDocs.length,
          classBreakdown: Array.from(sheetBreakdownMap.values()).sort((a, b) =>
            `${a.className} ${a.sectionName}`.localeCompare(`${b.className} ${b.sectionName}`)
          ),
        },
        finance: {
          totalInvoiced,
          totalCollected,
          totalWaived,
          totalOutstanding,
          todayCollected: Math.max(0, todayCollected),
          monthCollected: Math.max(0, monthCollected),
          ledgerEntryCount: transactions.length,
        },
        approvalsCount: pendingLeaves.length + pendingAdmissions.length,
      },
      pendingLeaves: pendingLeaves.map((lr) => ({
        id: lr.id,
        studentId: lr.studentId,
        studentName: lr.studentName,
        className: lr.className,
        sectionName: lr.sectionName,
        shift: lr.shift,
        fromDate: lr.startDate,
        toDate: lr.endDate,
        reason: lr.reason,
        status: lr.status,
      })),
      pendingAdmissions: pendingAdmissions.map((a) => ({
        id: a.id,
        fullName: a.applicantName,
        targetClass: a.grade,
        submittedAt: a.appliedTime,
        status: a.status,
      })),
      recentNotices: recentNotices.map((n) => ({
        id: n.id,
        title: n.title,
        publishDate: n.publishDate,
        badge: n.badge,
        category: n.category,
        description: n.description,
      })),
      recentAuditLogs: recentAuditLogs
        .filter((log) => {
          if (access.isSuperAdmin) return true;
          const act = String(log.action || '');
          return (
            !act.startsWith('auth.') &&
            !act.startsWith('head_of_institute.install_link_') &&
            !act.startsWith('payment.webhook_')
          );
        })
        .map((log) => ({
          id: log.id,
          action: log.action,
          summary: log.summary,
          actorName: log.actorName,
          actorRole: log.actorRole,
          timestamp: log.timestamp,
        })),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unable to load Head of Institute dashboard.' },
      { status: 500 }
    );
  }
}
