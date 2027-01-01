import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { StoredStudent, ensureSettingsDoc, sanitizeStudentOut } from '@/lib/server/erp-repository';
import { getSessionFromRequest, isAdminSession } from '@/lib/server/security';
import { AcademicClass } from '@/lib/types';
import { resolveDefaultBatchCycle } from '@/lib/academic-helpers';

function normalizeCycleDashes(val: string): string {
  return val.trim().replace(/[–—]/g, '-');
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!isAdminSession(session)) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const searchParams = req.nextUrl.searchParams;
    const batchCycle = (searchParams.get('batchCycle') || '').trim();
    const className = (searchParams.get('className') || '').trim();
    const group = (searchParams.get('group') || '').trim();
    const sectionName = (searchParams.get('sectionName') || '').trim();
    const shift = (searchParams.get('shift') || '').trim();
    const religionGroup = (searchParams.get('religionGroup') || '').trim();
    const gender = (searchParams.get('gender') || '').trim();
    const graduatedYear = (searchParams.get('graduatedYear') || '').trim();
    const view = (searchParams.get('view') || 'active').trim();

    if (view !== 'alumni' && view !== 'tc' && !className && !batchCycle) {
      return NextResponse.json(
        { error: 'Please select an Academic Year / Session or Class before searching.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const col = db.collection<StoredStudent>(COLLECTIONS.STUDENTS);

    const query: Record<string, unknown> =
      view === 'alumni'
        ? { status: { $in: ['Alumni', 'Graduated'] } }
        : view === 'tc'
          ? { status: 'Transferred', ...(className ? { className } : {}) }
          : {
              status: { $nin: ['Alumni', 'Graduated', 'Transferred'] },
              ...(className && className.toLowerCase() !== 'all' ? { className } : {}),
            };

    if (group && group.toLowerCase() !== 'all') {
      query.group = group === 'General' ? { $in: ['General', ''] } : group;
    }
    if (sectionName && sectionName.toLowerCase() !== 'all') {
      query.sectionName = sectionName === 'Common' ? { $in: ['Common', ''] } : sectionName;
    }
    if (shift && shift.toLowerCase() !== 'all') {
      query.shift = shift;
    }
    if (religionGroup && religionGroup.toLowerCase() !== 'all') {
      query.religionGroup = religionGroup;
    }
    if (gender && gender.toLowerCase() !== 'all') {
      query.gender = gender;
    }
    if (view === 'alumni' && graduatedYear && graduatedYear.toLowerCase() !== 'all') {
      query.graduatedYear = graduatedYear;
    }

    const hasSpecificClass = Boolean(className && className.toLowerCase() !== 'all');

    if (view !== 'alumni' && view !== 'tc' && batchCycle && batchCycle.toLowerCase() !== 'all') {
      const [settings, clsObj] = await Promise.all([
        ensureSettingsDoc(db),
        hasSpecificClass
          ? db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).findOne({ name: className })
          : Promise.resolve(null),
      ]);
      const normReq = normalizeCycleDashes(batchCycle);
      const cycleVariants = Array.from(
        new Set([batchCycle, normReq, normReq.replace(/-/g, '–')])
      );

      let matchesActiveDefault = false;
      if (hasSpecificClass) {
        const defaultCycle = resolveDefaultBatchCycle(
          className,
          settings.instituteRules,
          clsObj || undefined
        );
        matchesActiveDefault = normReq === normalizeCycleDashes(defaultCycle);
      } else {
        const activeCycles = [
          settings.instituteRules.activeAcademicYear,
          settings.instituteRules.activeCollegeSession,
          settings.instituteRules.hscYear1Session,
          settings.instituteRules.hscYear2Session,
        ]
          .map((v) => (v ? normalizeCycleDashes(v) : ''))
          .filter(Boolean);
        matchesActiveDefault = activeCycles.includes(normReq);
      }

      if (matchesActiveDefault) {
        query.$or = [
          { batchCycle: { $in: cycleVariants } },
          { batchCycle: { $exists: false } },
          { batchCycle: '' },
        ];
      } else {
        query.batchCycle = { $in: cycleVariants };
      }
    }

    const rawPage = searchParams.get('page');
    const rawLimit = searchParams.get('limit');
    const shouldPaginate = rawPage !== null || rawLimit !== null;

    if (shouldPaginate) {
      const parsedPage = parseInt(rawPage || '1', 10);
      const parsedLimit = parseInt(rawLimit || '50', 10);
      const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 50;
      const [total, docs] = await Promise.all([
        col.countDocuments(query),
        col
          .find(query)
          .sort(
            hasSpecificClass
              ? { rollNumber: 1, fullName: 1 }
              : { className: 1, sectionName: 1, rollNumber: 1, fullName: 1 }
          )
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
      ]);

      return NextResponse.json({
        ok: true,
        count: docs.length,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        students: docs.map((s) => sanitizeStudentOut(s, 'admin')),
      });
    }

    const docs = await col.find(query).sort({ rollNumber: 1, fullName: 1 }).toArray();

    // Sort multi-class results nicely by configured Academic Class order, then section & roll
    if (!hasSpecificClass && docs.length > 1) {
      const allClasses = await db
        .collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES)
        .find({}, { projection: { name: 1, order: 1 } })
        .toArray();
      const classOrder = new Map<string, number>();
      for (const c of allClasses) {
        classOrder.set(c.name.trim().toLowerCase(), typeof c.order === 'number' ? c.order : 999);
      }
      docs.sort((a, b) => {
        const oa = classOrder.get((a.className || '').trim().toLowerCase()) ?? 999;
        const ob = classOrder.get((b.className || '').trim().toLowerCase()) ?? 999;
        if (oa !== ob) return oa - ob;
        const clsCmp = (a.className || '').localeCompare(b.className || '');
        if (clsCmp !== 0) return clsCmp;
        const secCmp = (a.sectionName || '').localeCompare(b.sectionName || '');
        if (secCmp !== 0) return secCmp;
        const rollDiff = (Number(a.rollNumber) || 0) - (Number(b.rollNumber) || 0);
        if (rollDiff !== 0) return rollDiff;
        return (a.fullName || '').localeCompare(b.fullName || '');
      });
    }

    return NextResponse.json({
      ok: true,
      count: docs.length,
      total: docs.length,
      students: docs.map((s) => sanitizeStudentOut(s, 'admin')),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load student register.' },
      { status: 500 }
    );
  }
}
