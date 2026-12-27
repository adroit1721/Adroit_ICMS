import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { stripMongoDoc } from '@/lib/server/erp-repository';
import { getSessionFromRequest, hasAdminRole } from '@/lib/server/security';
import { StudentInvoice } from '@/lib/types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Accountant'])) {
    return NextResponse.json(
      { error: 'Admin or Accountant authorization required.' },
      { status: 403 }
    );
  }

  try {
    const sp = req.nextUrl.searchParams;
    const rawPage = parseInt(sp.get('page') || '1', 10);
    const rawLimit = parseInt(sp.get('limit') || '25', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 25;
    const status = (sp.get('status') || '').trim();
    const className = (sp.get('className') || '').trim();
    const q = (sp.get('q') || '').trim();

    const query: Record<string, unknown> = {};
    if (status && status.toLowerCase() !== 'all') {
      query.status = status;
    }
    if (className && className.toLowerCase() !== 'all') {
      query.className = className;
    }
    if (q) {
      const rx = { $regex: escapeRegex(q), $options: 'i' };
      const numeric = /^\d+$/.test(q) ? parseInt(q, 10) : NaN;
      query.$or = [
        { invoiceNo: rx },
        { studentName: rx },
        { transactionId: rx },
        ...(!Number.isNaN(numeric) ? [{ rollNumber: numeric }] : []),
      ];
    }

    const db = await getDb();
    const col = db.collection<StudentInvoice>(COLLECTIONS.INVOICES);

    const [total, items, summaryAgg] = await Promise.all([
      col.countDocuments(query),
      col
        .find(query)
        .sort({ paymentDate: -1, invoiceNo: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      col
        .aggregate<{
          totalInvoiced: number;
          totalCollected: number;
          pendingVerificationCount: number;
          unpaidCount: number;
          invoiceCount: number;
        }>([
          {
            $group: {
              _id: null,
              totalInvoiced: { $sum: { $ifNull: ['$totalPayable', 0] } },
              totalCollected: { $sum: { $ifNull: ['$paidAmount', 0] } },
              pendingVerificationCount: {
                $sum: { $cond: [{ $eq: ['$status', 'Pending Verification'] }, 1, 0] },
              },
              unpaidCount: {
                $sum: { $cond: [{ $ne: ['$status', 'Paid'] }, 1, 0] },
              },
              invoiceCount: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);

    const summary = summaryAgg[0] || {
      totalInvoiced: 0,
      totalCollected: 0,
      pendingVerificationCount: 0,
      unpaidCount: 0,
      invoiceCount: 0,
    };

    return NextResponse.json({
      ok: true,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        totalInvoiced: summary.totalInvoiced,
        totalCollected: summary.totalCollected,
        totalOutstanding: Math.max(0, summary.totalInvoiced - summary.totalCollected),
        pendingVerificationCount: summary.pendingVerificationCount,
        unpaidCount: summary.unpaidCount,
        invoiceCount: summary.invoiceCount,
      },
      items: items.map((doc) => stripMongoDoc(doc as unknown as Record<string, unknown>)),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load invoices.' },
      { status: 500 }
    );
  }
}
