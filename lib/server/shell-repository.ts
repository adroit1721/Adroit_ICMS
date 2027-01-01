import { Db } from 'mongodb';
import {
  AcademicClass,
  AcademicEvent,
  Subject,
} from '@/lib/types';
import { COLLECTIONS, getSyncMeta, isMongoConfigured } from './mongodb';
import { isCloudinaryConfigured } from './cloudinary';
import {
  DbStatusSummary,
  enrichAdminSessionFromDb,
  ensureSettingsDoc,
  stripMongoDoc,
} from './erp-repository';
import { isAdminSession, VerifiedSession } from './security';
import {
  sanitizeMfsConfigForScope,
  sanitizeSmsConfigForScope,
} from './config-sanitizer';

export interface ShellPayload {
  session: VerifiedSession | null;
  dbStatus: DbStatusSummary;
  settings: {
    cmsConfig: Awaited<ReturnType<typeof ensureSettingsDoc>>['cmsConfig'];
    instituteRules: Awaited<ReturnType<typeof ensureSettingsDoc>>['instituteRules'];
    admissionFormConfig: Awaited<ReturnType<typeof ensureSettingsDoc>>['admissionFormConfig'];
    mfsConfig: Awaited<ReturnType<typeof ensureSettingsDoc>>['mfsConfig'];
    smsConfig: Awaited<ReturnType<typeof ensureSettingsDoc>>['smsConfig'];
  };
  taxonomy: {
    academicClasses: AcademicClass[];
    subjects: Subject[];
    events: AcademicEvent[];
  };
  counts: {
    activeStudents: number;
    totalStudents: number;
    alumniStudents: number;
    totalTeachers: number;
    teachingStaff: number;
    supportStaff: number;
    publishedNotices: number;
    totalAdmissions: number;
    pendingAdmissions: number;
    admittedAdmissions: number;
    totalInvoiced: number;
    totalCollected: number;
    pendingLeaveRequests: number;
  };
}

/**
 * Lightweight app shell payload (~15-30 KB) replacing the monolithic `/api/bootstrap`
 * call for initial navigation, branding, permissions, taxonomy, and badge counts.
 * Heavy lists (students, admissions, invoices, marks, logs) load via paginated endpoints.
 */
export async function buildShellPayload(
  db: Db,
  session: VerifiedSession | null
): Promise<ShellPayload> {
  const liveSession = await enrichAdminSessionFromDb(db, session);
  const adminAuth = isAdminSession(liveSession);
  const teacherAuth = liveSession?.portal === 'teacher';
  const canSeeFees =
    adminAuth &&
    (liveSession?.role === 'Admin' || (liveSession?.permissions || []).includes('billing'));

  const [
    settings,
    syncMeta,
    adminCount,
    activeStudentCount,
    totalStudentCount,
    alumniStudentCount,
    totalTeacherCount,
    teachingStaffCount,
    publishedNoticeCount,
    totalAdmissionsCount,
    pendingAdmissionsCount,
    admittedAdmissionsCount,
    pendingLeaveCount,
    feeRows,
    classes,
    subjects,
    events,
  ] = await Promise.all([
    ensureSettingsDoc(db),
    getSyncMeta(db),
    db.collection(COLLECTIONS.ADMIN_USERS).countDocuments(),
    db.collection(COLLECTIONS.STUDENTS).countDocuments({ status: 'Active' }),
    adminAuth ? db.collection(COLLECTIONS.STUDENTS).countDocuments() : Promise.resolve(0),
    db.collection(COLLECTIONS.STUDENTS).countDocuments({ status: 'Alumni' }),
    db.collection(COLLECTIONS.TEACHERS).countDocuments(),
    db
      .collection(COLLECTIONS.TEACHERS)
      .countDocuments({ staffCategory: { $ne: 'Staff' } }),
    db.collection(COLLECTIONS.NOTICES).countDocuments(),
    adminAuth ? db.collection(COLLECTIONS.ADMISSIONS).countDocuments() : Promise.resolve(0),
    adminAuth
      ? db
          .collection(COLLECTIONS.ADMISSIONS)
          .countDocuments({ status: { $in: ['Pending', 'Under Review'] } })
      : Promise.resolve(0),
    adminAuth
      ? db.collection(COLLECTIONS.ADMISSIONS).countDocuments({ status: 'Admitted' })
      : Promise.resolve(0),
    adminAuth || teacherAuth
      ? db.collection(COLLECTIONS.LEAVE_REQUESTS).countDocuments({ status: 'Pending' })
      : Promise.resolve(0),
    canSeeFees
      ? db
          .collection<{ totalPayable?: number; paidAmount?: number }>(COLLECTIONS.INVOICES)
          .find({}, { projection: { _id: 0, totalPayable: 1, paidAmount: 1 } })
          .toArray()
      : Promise.resolve([]),
    db
      .collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES)
      .find({})
      .sort({ order: 1, name: 1 })
      .toArray(),
    db
      .collection<Subject>(COLLECTIONS.SUBJECTS)
      .find({})
      .sort({ order: 1, code: 1 })
      .toArray(),
    db
      .collection<AcademicEvent>(COLLECTIONS.EVENTS)
      .find(adminAuth || teacherAuth ? {} : { visibility: { $ne: 'Admin Only' } })
      .sort({ startDate: 1 })
      .toArray(),
  ]);

  let totalInvoiced = 0;
  let totalCollected = 0;
  for (const row of feeRows) {
    totalInvoiced += Number(row.totalPayable || 0);
    totalCollected += Number(row.paidAmount || 0);
  }
  const supportStaffCount = Math.max(0, totalTeacherCount - teachingStaffCount);

  return {
    session: liveSession,
    dbStatus: {
      mongoConfigured: isMongoConfigured(),
      mongoConnected: isMongoConfigured(),
      localDbActive: !isMongoConfigured(),
      storageMode: isMongoConfigured() ? 'mongodb' : 'local',
      cloudinaryConfigured: isCloudinaryConfigured(),
      needsInitialSetup: adminCount === 0,
      syncVersion: syncMeta.version,
      lastUpdatedAt: syncMeta.updatedAt,
    },
    settings: {
      cmsConfig: settings.cmsConfig,
      instituteRules: settings.instituteRules,
      admissionFormConfig: settings.admissionFormConfig,
      mfsConfig: sanitizeMfsConfigForScope(settings.mfsConfig, adminAuth),
      smsConfig: sanitizeSmsConfigForScope(settings.smsConfig, adminAuth),
    },
    taxonomy: {
      academicClasses: classes.map(
        (c) => stripMongoDoc(c as unknown as Record<string, unknown>) as unknown as AcademicClass
      ),
      subjects: subjects.map(
        (s) => stripMongoDoc(s as unknown as Record<string, unknown>) as unknown as Subject
      ),
      events: events.map(
        (e) => stripMongoDoc(e as unknown as Record<string, unknown>) as unknown as AcademicEvent
      ),
    },
    counts: {
      activeStudents: activeStudentCount,
      totalStudents: totalStudentCount || activeStudentCount,
      alumniStudents: alumniStudentCount,
      totalTeachers: totalTeacherCount,
      teachingStaff: teachingStaffCount,
      supportStaff: supportStaffCount,
      publishedNotices: publishedNoticeCount,
      totalAdmissions: totalAdmissionsCount,
      pendingAdmissions: pendingAdmissionsCount,
      admittedAdmissions: admittedAdmissionsCount,
      totalInvoiced,
      totalCollected,
      pendingLeaveRequests: pendingLeaveCount,
    },
  };
}
