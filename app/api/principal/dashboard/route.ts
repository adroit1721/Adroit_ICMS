import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest } from '@/lib/server/security';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session || !['Admin', 'Principal', 'Institute Manager'].includes(session.role)) {
      return NextResponse.json({ ok: false, error: 'Unauthorized executive access.' }, { status: 403 });
    }

    const db = await getDb();
    const todayStr = new Date().toISOString().split('T')[0];

    const [
      totalStudents,
      todayAttendance,
      invoices,
      pendingLeaves,
      pendingAdmissions,
      recentNotices,
      recentAuditLogs,
    ] = await Promise.all([
      db.collection(COLLECTIONS.STUDENTS).countDocuments({ status: 'Active' }),
      db.collection(COLLECTIONS.ATTENDANCE_RECORDS).find({ date: todayStr }).toArray(),
      db.collection(COLLECTIONS.INVOICES).find({}).toArray(),
      db.collection(COLLECTIONS.LEAVE_REQUESTS).find({ status: 'pending' }).sort({ createdAt: -1 }).toArray(),
      db.collection(COLLECTIONS.ADMISSIONS).find({ status: 'submitted' }).sort({ submittedAt: -1 }).toArray(),
      db.collection(COLLECTIONS.NOTICES).find({}).sort({ date: -1 }).limit(10).toArray(),
      db.collection(COLLECTIONS.AUDIT_LOGS).find({}).sort({ timestamp: -1 }).limit(20).toArray(),
    ]);

    // Calculate attendance metrics
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;

    todayAttendance.forEach((rec: Record<string, any>) => {
      const records = (rec.records || []) as Array<{ status?: string }>;
      records.forEach((r) => {
        if (r.status === 'P') presentCount++;
        else if (r.status === 'A') absentCount++;
        else if (r.status === 'L') lateCount++;
        else if (r.status === 'LV') leaveCount++;
      });
    });

    const attendanceMarkedTotal = presentCount + absentCount + lateCount + leaveCount;
    const attendancePercentage = attendanceMarkedTotal > 0 
      ? Math.round(((presentCount + lateCount) / attendanceMarkedTotal) * 100) 
      : 0;

    // Calculate finance metrics
    let totalInvoiced = 0;
    let totalCollected = 0;
    let todayCollected = 0;

    invoices.forEach((inv: Record<string, any>) => {
      totalInvoiced += Number(inv.totalPayable || 0);
      totalCollected += Number(inv.paidAmount || 0);
      const history = (inv.paymentHistory || []) as Array<{ paidAt?: string; amount?: number }>;
      history.forEach((h) => {
        if (h.paidAt && h.paidAt.startsWith(todayStr)) {
          todayCollected += Number(h.amount || 0);
        }
      });
    });

    const totalOutstanding = Math.max(0, totalInvoiced - totalCollected);

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      metrics: {
        totalStudents,
        attendance: {
          markedTotal: attendanceMarkedTotal,
          presentCount,
          absentCount,
          lateCount,
          leaveCount,
          attendancePercentage,
        },
        finance: {
          totalInvoiced,
          totalCollected,
          totalOutstanding,
          todayCollected,
        },
        approvalsCount: pendingLeaves.length + pendingAdmissions.length,
      },
      pendingLeaves,
      pendingAdmissions,
      recentNotices,
      recentAuditLogs,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
