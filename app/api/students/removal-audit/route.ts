import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { StoredStudent } from '@/lib/server/erp-repository';
import { assertTrustedOrigin, getSessionFromRequest, hasAdminRole } from '@/lib/server/security';
import { Exam, StudentInvoice } from '@/lib/types';

export interface StudentRemovalAuditEntry {
  id: string;
  systemId: string;
  fullName: string;
  className: string;
  sectionName: string;
  rollNumber: number;
  status: string;
  paidInvoiceCount: number;
  paidAmountTotal: number;
  publishedResultCount: number;
  isProtected: boolean;
  reasons: string[];
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager'])) {
    return NextResponse.json(
      { error: 'Admin or Institute Manager authorization required.' },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as { studentIds?: unknown };
    const rawIds = Array.isArray(body?.studentIds) ? body.studentIds : [];
    const studentIds = Array.from(
      new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))
    );

    if (studentIds.length === 0) {
      return NextResponse.json({
        ok: true,
        protectedStudents: [],
        cleanStudents: [],
      });
    }

    const db = await getDb();
    const idSet = new Set(studentIds);

    const [students, invoices, publishedResults, publishedExams] = await Promise.all([
      db
        .collection<StoredStudent>(COLLECTIONS.STUDENTS)
        .find({ id: { $in: studentIds } })
        .toArray(),
      db
        .collection<StudentInvoice>(COLLECTIONS.INVOICES)
        .find({
          studentId: { $in: studentIds },
          $or: [{ paidAmount: { $gt: 0 } }, { status: { $in: ['Paid', 'Partial'] } }],
        })
        .toArray(),
      db
        .collection<{ studentId?: string }>(COLLECTIONS.PUBLISHED_RESULTS)
        .find({ studentId: { $in: studentIds } })
        .toArray(),
      db
        .collection<Exam>(COLLECTIONS.EXAMS)
        .find({ isPublished: true })
        .toArray(),
    ]);

    const invoiceStats = new Map<string, { count: number; total: number }>();
    for (const inv of invoices) {
      const sid = String(inv.studentId || '').trim();
      if (!sid || !idSet.has(sid)) continue;
      const prev = invoiceStats.get(sid) || { count: 0, total: 0 };
      prev.count += 1;
      prev.total += Number(inv.paidAmount || 0);
      invoiceStats.set(sid, prev);
    }

    const publishedResultCounts = new Map<string, number>();
    for (const pr of publishedResults) {
      const sid = String(pr.studentId || '').trim();
      if (!sid || !idSet.has(sid)) continue;
      publishedResultCounts.set(sid, (publishedResultCounts.get(sid) || 0) + 1);
    }

    for (const ex of publishedExams) {
      const records = ex.savedTabulation?.records || [];
      if (records.length === 0) continue;
      const seenInExam = new Set<string>();
      for (const rec of records) {
        const sid = String(rec.studentId || '').trim();
        if (!sid || !idSet.has(sid) || seenInExam.has(sid)) continue;
        seenInExam.add(sid);
        publishedResultCounts.set(sid, (publishedResultCounts.get(sid) || 0) + 1);
      }
    }

    const protectedStudents: StudentRemovalAuditEntry[] = [];
    const cleanStudents: StudentRemovalAuditEntry[] = [];

    for (const stu of students) {
      const inv = invoiceStats.get(stu.id) || { count: 0, total: 0 };
      const resCount = publishedResultCounts.get(stu.id) || 0;
      const reasons: string[] = [];
      if (inv.count > 0) {
        reasons.push(
          `${inv.count} paid/partial invoice${inv.count > 1 ? 's' : ''} (৳${inv.total.toLocaleString()})`
        );
      }
      if (resCount > 0) {
        reasons.push(`${resCount} published exam result${resCount > 1 ? 's' : ''}`);
      }
      const isProtected = inv.count > 0 || resCount > 0;
      const entry: StudentRemovalAuditEntry = {
        id: stu.id,
        systemId: stu.systemId,
        fullName: stu.fullName,
        className: stu.className,
        sectionName: stu.sectionName,
        rollNumber: stu.rollNumber,
        status: stu.status,
        paidInvoiceCount: inv.count,
        paidAmountTotal: inv.total,
        publishedResultCount: resCount,
        isProtected,
        reasons,
      };
      if (isProtected) {
        protectedStudents.push(entry);
      } else {
        cleanStudents.push(entry);
      }
    }

    protectedStudents.sort((a, b) => a.rollNumber - b.rollNumber);
    cleanStudents.sort((a, b) => a.rollNumber - b.rollNumber);

    return NextResponse.json({
      ok: true,
      protectedStudents,
      cleanStudents,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to audit student removal eligibility' },
      { status: 500 }
    );
  }
}
