import { NextRequest, NextResponse } from 'next/server';
import { Filter } from 'mongodb';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest, isAdminSession } from '@/lib/server/security';
import { stripMongoDoc } from '@/lib/server/erp-repository';
import {
  buildPaginatedResponse,
  cleanQueryString,
  escapeRegex,
  parsePagination,
} from '@/lib/server/pagination';
import { StudentInvoice } from '@/lib/types';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const isAdmin = isAdminSession(session);
  const isStudent = session.portal === 'student';
  if (!isAdmin && !isStudent) {
    return NextResponse.json(
      { error: 'Admin, accountant, or student access required.' },
      { status: 403 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, q } = parsePagination(sp, { defaultLimit: 25, maxLimit: 100 });
  const month = cleanQueryString(sp.get('month'), 30);
  const status = cleanQueryString(sp.get('status'), 30);
  const className = cleanQueryString(sp.get('className'), 60);
  const studentId = cleanQueryString(sp.get('studentId'), 80);

  try {
    const db = await getDb();
    const filter: Filter<StudentInvoice> = {};

    // Students are strictly scoped to their own ledger rows regardless of query params
    if (isStudent) {
      filter.studentId = session.userId;
    } else if (studentId) {
      filter.studentId = studentId;
    }

    if (month) filter.month = month;
    if (status) filter.status = status as StudentInvoice['status'];
    if (className) filter.className = className;

    if (q) {
      const rx = { $regex: escapeRegex(q), $options: 'i' };
      const orBranches: Filter<StudentInvoice>[] = [
        { invoiceNo: rx },
        { studentName: rx },
        { systemId: rx },
        { transactionId: rx },
        { receiptNo: rx },
      ];
      if (/^\d+$/.test(q)) {
        orBranches.push({ rollNumber: parseInt(q, 10) });
      }
      filter.$or = orBranches;
    }

    const col = db.collection<StudentInvoice>(COLLECTIONS.INVOICES);
    const [total, rawItems] = await Promise.all([
      col.countDocuments(filter),
      col
        .find(filter)
        .sort({ paymentDate: -1, invoiceNo: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    ]);

    const items = rawItems.map(
      (doc) => stripMongoDoc(doc as unknown as Record<string, unknown>) as unknown as StudentInvoice
    );

    return NextResponse.json(buildPaginatedResponse(items, total, page, limit), {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('Paginated invoices list error:', err);
    return NextResponse.json({ error: 'Failed to load invoices list.' }, { status: 500 });
  }
}
