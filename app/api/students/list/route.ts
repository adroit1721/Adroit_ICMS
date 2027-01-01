import { NextRequest, NextResponse } from 'next/server';
import { Filter } from 'mongodb';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest, isAdminSession } from '@/lib/server/security';
import {
  sanitizeStudentOut,
  StoredStudent,
  StoredTeacher,
} from '@/lib/server/erp-repository';
import {
  buildPaginatedResponse,
  cleanQueryString,
  escapeRegex,
  parsePagination,
} from '@/lib/server/pagination';
import { Exam } from '@/lib/types';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const isAdmin = isAdminSession(session);
  const isTeacher = session.portal === 'teacher';
  if (!isAdmin && !isTeacher) {
    return NextResponse.json({ error: 'Admin or teacher access required.' }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, q } = parsePagination(sp, { defaultLimit: 25, maxLimit: 100 });
  const className = cleanQueryString(sp.get('className'), 60);
  const sectionName = cleanQueryString(sp.get('sectionName'), 40);
  const group = cleanQueryString(sp.get('group'), 40);
  const shift = cleanQueryString(sp.get('shift'), 30);
  const status = cleanQueryString(sp.get('status'), 30);
  const batchCycle = cleanQueryString(sp.get('batchCycle'), 30);

  try {
    const db = await getDb();
    const filter: Filter<StoredStudent> = {};

    if (isTeacher) {
      const assignedClasses = new Set<string>();
      const [teacherDoc, exams] = await Promise.all([
        db.collection<StoredTeacher>(COLLECTIONS.TEACHERS).findOne({ id: session.userId }),
        db
          .collection<Exam>(COLLECTIONS.EXAMS)
          .find({}, { projection: { examinerAssignments: 1 } })
          .toArray(),
      ]);

      for (const assignment of teacherDoc?.assignedClasses || []) {
        const clsName =
          typeof assignment === 'string'
            ? (assignment as string)
            : assignment?.className;
        if (typeof clsName === 'string' && clsName.trim()) {
          const trimmed = clsName.trim();
          const base = trimmed.split(/[•|-]/)[0]?.trim();
          if (base) assignedClasses.add(base);
          assignedClasses.add(trimmed);
        }
      }
      for (const exam of exams) {
        for (const a of exam.examinerAssignments || []) {
          if (a.teacherId === session.userId && a.className) {
            assignedClasses.add(a.className);
          }
        }
      }

      if (assignedClasses.size === 0) {
        return NextResponse.json(buildPaginatedResponse([], 0, page, limit), {
          headers: { 'Cache-Control': 'private, no-store, max-age=0' },
        });
      }

      if (className) {
        if (!assignedClasses.has(className)) {
          return NextResponse.json(buildPaginatedResponse([], 0, page, limit), {
            headers: { 'Cache-Control': 'private, no-store, max-age=0' },
          });
        }
        filter.className = className;
      } else {
        filter.className = { $in: Array.from(assignedClasses) };
      }
    } else if (className) {
      filter.className = className;
    }

    if (sectionName) filter.sectionName = sectionName;
    if (group) filter.group = group as StoredStudent['group'];
    if (shift) filter.shift = shift as StoredStudent['shift'];
    if (status) filter.status = status as StoredStudent['status'];
    if (batchCycle) filter.batchCycle = batchCycle;

    if (q) {
      const rx = { $regex: escapeRegex(q), $options: 'i' };
      const numericRoll = /^\d+$/.test(q) ? parseInt(q, 10) : NaN;
      const orBranches: Filter<StoredStudent>[] = [
        { fullName: rx },
        { banglaName: rx },
        { systemId: rx },
        { registrationNumber: rx },
      ];
      if (isAdmin) {
        orBranches.push({ phone: rx });
      }
      if (Number.isFinite(numericRoll)) {
        orBranches.push({ rollNumber: numericRoll });
      }
      filter.$or = orBranches;
    }

    const col = db.collection<StoredStudent>(COLLECTIONS.STUDENTS);
    const [total, rawItems] = await Promise.all([
      col.countDocuments(filter),
      col
        .find(filter)
        .sort({ className: 1, sectionName: 1, rollNumber: 1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    ]);

    const scope = isAdmin ? 'admin' : 'teacher';
    const items = rawItems.map((doc) => sanitizeStudentOut(doc, scope));

    return NextResponse.json(buildPaginatedResponse(items, total, page, limit), {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('Paginated students list error:', err);
    return NextResponse.json({ error: 'Failed to load students list.' }, { status: 500 });
  }
}
