import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { stripMongoDoc } from '@/lib/server/erp-repository';
import { getSessionFromRequest, hasAdminRole } from '@/lib/server/security';
import { AdmissionApplication } from '@/lib/types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager', 'Accountant'])) {
    return NextResponse.json({ error: 'Administrative authorization required.' }, { status: 403 });
  }

  try {
    const sp = req.nextUrl.searchParams;
    const rawPage = parseInt(sp.get('page') || '1', 10);
    const rawLimit = parseInt(sp.get('limit') || '25', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 25;
    const status = (sp.get('status') || '').trim();
    const grade = (sp.get('grade') || '').trim();
    const targetAcademicYear = (sp.get('targetAcademicYear') || '').trim();
    const q = (sp.get('q') || '').trim();

    const query: Record<string, unknown> = {};
    if (status && status.toLowerCase() !== 'all') {
      query.status = status;
    }
    if (grade && grade.toLowerCase() !== 'all') {
      query.grade = grade;
    }
    if (targetAcademicYear && targetAcademicYear.toLowerCase() !== 'all') {
      query.targetAcademicYear = targetAcademicYear;
    }
    if (q) {
      const rx = { $regex: escapeRegex(q), $options: 'i' };
      query.$or = [
        { applicationCode: rx },
        { applicantName: rx },
        { phone: rx },
        { fatherName: rx },
      ];
    }

    const db = await getDb();
    const col = db.collection<AdmissionApplication>(COLLECTIONS.ADMISSIONS);
    const [total, items] = await Promise.all([
      col.countDocuments(query),
      col
        .find(query)
        .sort({ appliedTime: -1, id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
    ]);

    return NextResponse.json({
      ok: true,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      items: items.map((doc) => stripMongoDoc(doc as unknown as Record<string, unknown>)),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load admissions.' },
      { status: 500 }
    );
  }
}
