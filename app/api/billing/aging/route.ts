import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest, hasAdminRole } from '@/lib/server/security';
import {
  daysBetweenDates,
  getTodayDateBD,
  inferInvoiceDueDate,
  isValidDateString,
  normalizeCsvCell,
  stripId,
} from '@/lib/server/billing-ledger';
import { StudentInvoice } from '@/lib/types';

interface DefaulterInvoiceDetail {
  invoiceId: string;
  invoiceNo: string;
  month: string;
  dueDate: string;
  daysOverdue: number;
  bucket: '0-30' | '31-60' | '61-90' | '90+';
  netPayable: number;
  paidAmount: number;
  dueAmount: number;
  status: StudentInvoice['status'];
}

interface DefaulterStudentRow {
  studentId: string;
  studentName: string;
  rollNumber: number;
  className: string;
  sectionName: string;
  invoiceCount: number;
  oldestDueDate: string;
  maxDaysOverdue: number;
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  totalDue: number;
  invoices: DefaulterInvoiceDetail[];
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager', 'Accountant'])) {
    return NextResponse.json({ error: 'Administrative authorization required.' }, { status: 403 });
  }

  try {
    const sp = req.nextUrl.searchParams;
    const className = (sp.get('className') || 'ALL').trim();
    const asOfRaw = (sp.get('asOfDate') || '').trim();
    const asOfDate = isValidDateString(asOfRaw) ? asOfRaw : getTodayDateBD();
    const format = (sp.get('format') || 'json').toLowerCase();

    const db = await getDb();
    const query: Record<string, unknown> = {
      status: { $in: ['Unpaid', 'Partial', 'Pending Verification'] },
    };
    if (className && className !== 'ALL') {
      query.className = className;
    }

    const rawInvoices = await db.collection<StudentInvoice>(COLLECTIONS.INVOICES).find(query).toArray();
    const invoices = rawInvoices.map(
      (i) => stripId(i as unknown as Record<string, unknown>) as unknown as StudentInvoice
    );

    const byStudent = new Map<string, DefaulterStudentRow>();
    const totals = {
      totalDue: 0,
      bucket0to30: 0,
      bucket31to60: 0,
      bucket61to90: 0,
      bucket90Plus: 0,
      studentCount: 0,
      invoiceCount: 0,
    };

    for (const inv of invoices) {
      const dueAmount = Math.max(0, Number(inv.totalPayable || 0) - Number(inv.paidAmount || 0));
      if (dueAmount <= 0) continue;

      const dueDate = inferInvoiceDueDate(inv);
      const daysOverdue = daysBetweenDates(dueDate, asOfDate);
      const bucket: DefaulterInvoiceDetail['bucket'] =
        daysOverdue > 90
          ? '90+'
          : daysOverdue > 60
          ? '61-90'
          : daysOverdue > 30
          ? '31-60'
          : '0-30';

      const detail: DefaulterInvoiceDetail = {
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNo,
        month: inv.month,
        dueDate,
        daysOverdue,
        bucket,
        netPayable: inv.totalPayable,
        paidAmount: inv.paidAmount || 0,
        dueAmount,
        status: inv.status,
      };

      const existing = byStudent.get(inv.studentId) || {
        studentId: inv.studentId,
        studentName: inv.studentName,
        rollNumber: inv.rollNumber,
        className: inv.className,
        sectionName: inv.sectionName,
        invoiceCount: 0,
        oldestDueDate: dueDate,
        maxDaysOverdue: 0,
        bucket0to30: 0,
        bucket31to60: 0,
        bucket61to90: 0,
        bucket90Plus: 0,
        totalDue: 0,
        invoices: [],
      };

      existing.invoiceCount += 1;
      existing.totalDue += dueAmount;
      if (dueDate < existing.oldestDueDate) existing.oldestDueDate = dueDate;
      if (daysOverdue > existing.maxDaysOverdue) existing.maxDaysOverdue = daysOverdue;
      if (bucket === '0-30') {
        existing.bucket0to30 += dueAmount;
        totals.bucket0to30 += dueAmount;
      } else if (bucket === '31-60') {
        existing.bucket31to60 += dueAmount;
        totals.bucket31to60 += dueAmount;
      } else if (bucket === '61-90') {
        existing.bucket61to90 += dueAmount;
        totals.bucket61to90 += dueAmount;
      } else {
        existing.bucket90Plus += dueAmount;
        totals.bucket90Plus += dueAmount;
      }
      existing.invoices.push(detail);
      byStudent.set(inv.studentId, existing);

      totals.totalDue += dueAmount;
      totals.invoiceCount += 1;
    }

    const students = Array.from(byStudent.values()).sort((a, b) => {
      if (b.maxDaysOverdue !== a.maxDaysOverdue) return b.maxDaysOverdue - a.maxDaysOverdue;
      return b.totalDue - a.totalDue;
    });
    totals.studentCount = students.length;

    if (format === 'csv') {
      const headers = [
        'Student Name',
        'Class',
        'Section',
        'Roll',
        'Unpaid Invoices',
        'Oldest Due Date',
        'Max Days Overdue',
        '0-30 Days (BDT)',
        '31-60 Days (BDT)',
        '61-90 Days (BDT)',
        '90+ Days (BDT)',
        'Total Due (BDT)',
      ];
      const csvLines = [headers.map(normalizeCsvCell).join(',')];
      for (const s of students) {
        csvLines.push(
          [
            s.studentName,
            s.className,
            s.sectionName,
            s.rollNumber,
            s.invoiceCount,
            s.oldestDueDate,
            s.maxDaysOverdue,
            s.bucket0to30,
            s.bucket31to60,
            s.bucket61to90,
            s.bucket90Plus,
            s.totalDue,
          ]
            .map(normalizeCsvCell)
            .join(',')
        );
      }
      return new NextResponse(csvLines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="aging-defaulters-${asOfDate}.csv"`,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      asOfDate,
      totals,
      students,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to compute aging defaulters.' },
      { status: 500 }
    );
  }
}
