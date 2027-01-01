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
import { AdmissionApplication } from '@/lib/types';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isAdminSession(session)) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, q } = parsePagination(sp, { defaultLimit: 25, maxLimit: 100 });
  const status = cleanQueryString(sp.get('status'), 30);
  const grade = cleanQueryString(sp.get('grade'), 60);
  const year = cleanQueryString(sp.get('year'), 20);
  const applicationType = cleanQueryString(sp.get('type'), 20);

  try {
    const db = await getDb();
    const filter: Filter<AdmissionApplication> = {};

    if (status) filter.status = status as AdmissionApplication['status'];
    if (grade) filter.grade = grade;
    if (year) filter.targetAcademicYear = year;
    if (applicationType === 'new' || applicationType === 're-admission') {
      filter.applicationType = applicationType;
    }

    if (q) {
      const rx = { $regex: escapeRegex(q), $options: 'i' };
      filter.$or = [
        { applicantName: rx },
        { banglaName: rx },
        { applicationCode: rx },
        { grade: rx },
        { phone: rx },
        { fatherPhone: rx },
        { linkedSystemId: rx },
        { 'paymentSummary.trxId': rx } as Filter<AdmissionApplication>,
      ];
    }

    const col = db.collection<AdmissionApplication>(COLLECTIONS.ADMISSIONS);
    const [total, rawItems] = await Promise.all([
      col.countDocuments(filter),
      col
        .find(filter)
        .sort({ appliedTime: -1, id: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    ]);

    const items = rawItems.map(
      (doc) => stripMongoDoc(doc as unknown as Record<string, unknown>) as unknown as AdmissionApplication
    );

    return NextResponse.json(buildPaginatedResponse(items, total, page, limit), {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('Paginated admissions list error:', err);
    return NextResponse.json({ error: 'Failed to load admissions list.' }, { status: 500 });
  }
}
