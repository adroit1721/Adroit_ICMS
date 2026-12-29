import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest } from '@/lib/server/security';
import { ObjectId } from 'mongodb';

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session || !['Admin', 'Principal', 'Institute Manager'].includes(session.role)) {
      return NextResponse.json({ ok: false, error: 'Unauthorized executive action.' }, { status: 403 });
    }

    const body = await req.json();
    const { actionType } = body;
    const db = await getDb();

    if (actionType === 'review_leave') {
      const { leaveId, status, rejectionReason } = body;
      if (!leaveId || !['approved', 'rejected'].includes(status)) {
        return NextResponse.json({ ok: false, error: 'Invalid leave action parameters.' }, { status: 400 });
      }

      const leaveCol = db.collection(COLLECTIONS.LEAVE_REQUESTS);
      let queryId: any = leaveId;
      try {
        queryId = new ObjectId(leaveId);
      } catch {
        // string id fallback
      }

      const leaveReq = await leaveCol.findOne({ $or: [{ _id: queryId }, { id: leaveId }] });
      if (!leaveReq) {
        return NextResponse.json({ ok: false, error: 'Leave request not found.' }, { status: 404 });
      }

      await leaveCol.updateOne(
        { $or: [{ _id: queryId }, { id: leaveId }] },
        {
          $set: {
            status,
            rejectionReason: status === 'rejected' ? rejectionReason || '' : '',
            reviewedBy: session.username || 'Principal',
            reviewedAt: new Date().toISOString(),
          },
        }
      );

      // If approved, mark attendance as LV for dates
      if (status === 'approved' && leaveReq.studentId && leaveReq.startDate && leaveReq.endDate) {
        const attendanceCol = db.collection(COLLECTIONS.ATTENDANCE_RECORDS);
        const start = new Date(leaveReq.startDate);
        const end = new Date(leaveReq.endDate);
        const curr = new Date(start);

        while (curr <= end) {
          const dateStr = curr.toISOString().split('T')[0];
          const student = await db.collection(COLLECTIONS.STUDENTS).findOne({
            $or: [{ id: leaveReq.studentId }, { studentId: leaveReq.studentId }],
          });

          if (student && student.className) {
            const query = {
              date: dateStr,
              className: student.className,
              sectionName: student.sectionName || 'A',
              group: student.group || 'General',
              shift: student.shift || 'Morning',
            };

            const existing = await attendanceCol.findOne(query);
            if (existing) {
              const records = (existing.records || []) as Array<Record<string, any>>;
              const idx = records.findIndex((r) => r.studentId === leaveReq.studentId);
              if (idx >= 0) {
                records[idx].status = 'LV';
                records[idx].remarks = `Leave Approved: ${leaveReq.reason || ''}`;
              } else {
                records.push({
                  studentId: student.id || leaveReq.studentId,
                  rollNumber: student.rollNumber || 1,
                  studentName: student.name || 'Student',
                  status: 'LV',
                  remarks: `Leave Approved: ${leaveReq.reason || ''}`,
                });
              }
              await attendanceCol.updateOne(query, { $set: { records, updatedAt: new Date().toISOString() } });
            }
          }
          curr.setDate(curr.getDate() + 1);
        }
      }

      return NextResponse.json({ ok: true, message: `Leave request ${status} successfully.` });
    }

    if (actionType === 'broadcast_notice') {
      const { title, content, badge, targetRole } = body;
      if (!title || !content) {
        return NextResponse.json({ ok: false, error: 'Title and content are required.' }, { status: 400 });
      }

      const noticesCol = db.collection(COLLECTIONS.NOTICES);
      await noticesCol.insertOne({
        id: `notice-${Date.now()}`,
        title,
        content,
        badge: badge || 'New',
        date: new Date().toISOString().split('T')[0],
        targetRole: targetRole || 'All',
        author: session.username || 'Principal',
        createdAt: new Date().toISOString(),
      });

      return NextResponse.json({ ok: true, message: 'Broadcast notice published successfully.' });
    }

    return NextResponse.json({ ok: false, error: 'Unknown action type.' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
