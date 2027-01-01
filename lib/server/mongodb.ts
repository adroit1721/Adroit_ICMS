import { Db, MongoClient } from 'mongodb';
import { getLocalDb } from './local-db';

export const COLLECTIONS = {
  SETTINGS: 'institute_settings',
  ADMIN_USERS: 'admin_users',
  ACADEMIC_CLASSES: 'academic_classes',
  SUBJECTS: 'subjects',
  CLASS_ROUTINES: 'class_routines',
  TEACHERS: 'teachers',
  STUDENTS: 'students',
  ADMISSIONS: 'admissions',
  EXAMS: 'exams',
  MARK_ENTRIES: 'mark_entries',
  PUBLISHED_RESULTS: 'published_results',
  INVOICES: 'invoices',
  NOTICES: 'notices',
  EVENTS: 'events',
  SMS_LOGS: 'sms_logs',
  ATTENDANCE_RECORDS: 'attendance_records',
  LEAVE_REQUESTS: 'leave_requests',
  ATTENDANCE_EXCEPTIONS: 'attendance_exceptions',
  FEE_HEADS: 'fee_heads',
  CLASS_FEE_STRUCTURES: 'class_fee_structures',
  PAYMENT_TRANSACTIONS: 'payment_transactions',
  AUDIT_LOGS: 'audit_logs',
  RATE_LIMITS: 'rate_limits',
  SYNC_META: 'sync_meta',
  BIOMETRIC_DEVICES: 'biometric_devices',
  BIOMETRIC_MAPPINGS: 'biometric_mappings',
  BIOMETRIC_PUNCHES: 'biometric_punches',
  STAFF_ATTENDANCE_RECORDS: 'staff_attendance_records',
} as const;

export type CollectionKey = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

declare global {
  var __mongoClientPromise: Promise<MongoClient> | undefined;
  var __mongoIndexesPromise: Promise<void> | undefined;
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

export function getStorageMode(): 'mongodb' | 'local' {
  return isMongoConfigured() ? 'mongodb' : 'local';
}

export function getMongoDbName(): string {
  const configured = process.env.MONGODB_DB_NAME?.trim();
  if (configured) return configured;

  const uri = process.env.MONGODB_URI?.trim() || '';
  const match = uri.match(/mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i);
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  return isMongoConfigured() ? 'school_erp_prod' : 'local_workspace_db';
}

export function formatMongoConnectionError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'MongoDB connection failed');
  const lower = raw.toLowerCase();

  if (
    lower.includes('tlsv1 alert internal error') ||
    lower.includes('ssl alert number 80') ||
    lower.includes('mongoserverselectionerror') ||
    lower.includes('timed out') ||
    lower.includes('econnrefused')
  ) {
    return 'MongoDB Atlas rejected or timed out the TLS connection (SSL Alert 80). In MongoDB Atlas, go to Security → Network Access → Add IP Address → "Allow Access from Anywhere" (0.0.0.0/0) so dynamic cloud servers (AI Studio / Vercel) can connect.';
  }

  if (lower.includes('authentication failed') || lower.includes('bad auth')) {
    return 'MongoDB Atlas authentication failed. Check the database username and password in MONGODB_URI (URL-encode special characters like @, #, %, :).';
  }

  if (lower.includes('enotfound') || lower.includes('querysrv')) {
    return 'MongoDB Atlas cluster hostname could not be resolved. Verify the cluster address in MONGODB_URI.';
  }

  return raw;
}

async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not configured.');
  }

  if (!globalThis.__mongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 4500,
      connectTimeoutMS: 4500,
    });
    globalThis.__mongoClientPromise = client.connect().catch((err) => {
      globalThis.__mongoClientPromise = undefined;
      throw err;
    });
  }

  return globalThis.__mongoClientPromise;
}

async function ensureIndexes(db: Db): Promise<void> {
  if (!globalThis.__mongoIndexesPromise) {
    globalThis.__mongoIndexesPromise = (async () => {
      try {
        await db.collection(COLLECTIONS.ACADEMIC_CLASSES).dropIndex('name_1');
      } catch {
        // Legacy index may already be removed or absent
      }
      try {
        await db
          .collection(COLLECTIONS.ATTENDANCE_RECORDS)
          .dropIndex('date_1_className_1_group_1_sectionName_1_shift_1');
      } catch {
        // Legacy 5-field unique index may already be replaced or absent
      }
      await Promise.all([
        db.collection(COLLECTIONS.ADMIN_USERS).createIndex({ username: 1 }, { unique: true }),
        db.collection(COLLECTIONS.ADMIN_USERS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.ACADEMIC_CLASSES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.ACADEMIC_CLASSES).createIndex({ activeCycle: 1, name: 1 }),
        db.collection(COLLECTIONS.SUBJECTS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.SUBJECTS).createIndex({ classLevel: 1, code: 1 }),
        db.collection(COLLECTIONS.CLASS_ROUTINES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.CLASS_ROUTINES).createIndex({ className: 1, shift: 1, sectionName: 1, day: 1 }),
        db.collection(COLLECTIONS.TEACHERS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.TEACHERS).createIndex({ email: 1 }, { sparse: true }),
        db.collection(COLLECTIONS.STUDENTS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.STUDENTS).createIndex({ systemId: 1 }, { unique: true }),
        db.collection(COLLECTIONS.STUDENTS).createIndex({ registrationNumber: 1 }, { sparse: true }),
        db.collection(COLLECTIONS.STUDENTS).createIndex({ status: 1, className: 1, sectionName: 1, rollNumber: 1 }),
        db.collection(COLLECTIONS.STUDENTS).createIndex({ batchCycle: 1, className: 1, status: 1 }),
        db.collection(COLLECTIONS.ADMISSIONS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.ADMISSIONS).createIndex({ applicationCode: 1 }, { unique: true }),
        db.collection(COLLECTIONS.ADMISSIONS).createIndex({ status: 1, appliedTime: -1 }),
        db.collection(COLLECTIONS.ADMISSIONS).createIndex({ targetAcademicYear: 1, grade: 1 }),
        db.collection(COLLECTIONS.EXAMS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.MARK_ENTRIES).createIndex({ id: 1 }, { unique: true }),
        db
          .collection(COLLECTIONS.MARK_ENTRIES)
          .createIndex({ examId: 1, studentId: 1, subjectId: 1 }, { unique: true }),
        db.collection(COLLECTIONS.MARK_ENTRIES).createIndex({ examId: 1, subjectId: 1 }),
        db.collection(COLLECTIONS.MARK_ENTRIES).createIndex({ studentId: 1 }),
        db
          .collection(COLLECTIONS.PUBLISHED_RESULTS)
          .createIndex({ examId: 1, studentId: 1 }, { unique: true }),
        db.collection(COLLECTIONS.PUBLISHED_RESULTS).createIndex({ studentId: 1, examId: 1 }),
        db.collection(COLLECTIONS.PUBLISHED_RESULTS).createIndex({ systemId: 1 }),
        db.collection(COLLECTIONS.INVOICES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.INVOICES).createIndex({ invoiceNo: 1 }, { unique: true }),
        db.collection(COLLECTIONS.INVOICES).createIndex({ studentId: 1, month: 1 }),
        db.collection(COLLECTIONS.INVOICES).createIndex({ status: 1, paymentDate: -1 }),
        db.collection(COLLECTIONS.INVOICES).createIndex({ transactionId: 1 }, { sparse: true }),
        db.collection(COLLECTIONS.INVOICES).createIndex({ applicationId: 1 }, { sparse: true }),
        db
          .collection(COLLECTIONS.INVOICES)
          .createIndex(
            { invoiceDedupKey: 1 },
            { unique: true, partialFilterExpression: { invoiceDedupKey: { $type: 'string' } } }
          ),
        db.collection(COLLECTIONS.NOTICES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.EVENTS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.SMS_LOGS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.SMS_LOGS).createIndex({ sentAt: -1 }),
        db.collection(COLLECTIONS.ATTENDANCE_RECORDS).createIndex({ id: 1 }, { unique: true }),
        db
          .collection(COLLECTIONS.ATTENDANCE_RECORDS)
          .createIndex(
            { date: 1, className: 1, group: 1, sectionName: 1, shift: 1, periodKey: 1 },
            { unique: true }
          ),
        db.collection(COLLECTIONS.ATTENDANCE_RECORDS).createIndex({ className: 1, date: -1 }),
        db.collection(COLLECTIONS.ATTENDANCE_RECORDS).createIndex({ date: -1 }),
        db.collection(COLLECTIONS.ATTENDANCE_RECORDS).createIndex({ date: 1, smsNotifiedStudentIds: 1 }),
        db.collection(COLLECTIONS.LEAVE_REQUESTS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.LEAVE_REQUESTS).createIndex({ studentId: 1, createdAt: -1 }),
        db.collection(COLLECTIONS.LEAVE_REQUESTS).createIndex({ status: 1, className: 1, startDate: -1 }),
        db.collection(COLLECTIONS.LEAVE_REQUESTS).createIndex({ className: 1, sectionName: 1, status: 1 }),
        db.collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS).createIndex({ kind: 1, date: 1, className: 1, sectionName: 1 }),
        db.collection(COLLECTIONS.FEE_HEADS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.FEE_HEADS).createIndex({ code: 1 }, { unique: true }),
        db.collection(COLLECTIONS.CLASS_FEE_STRUCTURES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.CLASS_FEE_STRUCTURES).createIndex({ className: 1, academicYear: 1 }, { unique: true }),
        db.collection(COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ receiptNo: 1 }, { unique: true }),
        db.collection(COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ invoiceId: 1, createdAt: 1 }),
        db.collection(COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ studentId: 1, createdAt: -1 }),
        db.collection(COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ recordedDate: -1, method: 1 }),
        db.collection(COLLECTIONS.PAYMENT_TRANSACTIONS).createIndex({ reversesTxId: 1 }, { sparse: true }),
        db.collection(COLLECTIONS.AUDIT_LOGS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.AUDIT_LOGS).createIndex({ timestamp: -1 }),
        db.collection(COLLECTIONS.AUDIT_LOGS).createIndex({ actorId: 1, timestamp: -1 }),
        db.collection(COLLECTIONS.AUDIT_LOGS).createIndex({ action: 1, timestamp: -1 }),
        db.collection(COLLECTIONS.RATE_LIMITS).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        db.collection(COLLECTIONS.BIOMETRIC_DEVICES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.BIOMETRIC_DEVICES).createIndex({ serialNumber: 1 }, { unique: true }),
        db.collection(COLLECTIONS.BIOMETRIC_MAPPINGS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.BIOMETRIC_MAPPINGS).createIndex({ deviceId: 1, deviceUserId: 1 }, { unique: true }),
        db.collection(COLLECTIONS.BIOMETRIC_MAPPINGS).createIndex({ targetType: 1, targetId: 1 }),
        db.collection(COLLECTIONS.BIOMETRIC_PUNCHES).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.BIOMETRIC_PUNCHES).createIndex({ dedupKey: 1 }, { unique: true }),
        db.collection(COLLECTIONS.BIOMETRIC_PUNCHES).createIndex({ date: -1, status: 1 }),
        db.collection(COLLECTIONS.BIOMETRIC_PUNCHES).createIndex({ date: 1, mappedTargetType: 1, mappedTargetId: 1 }),
        db.collection(COLLECTIONS.BIOMETRIC_PUNCHES).createIndex({ deviceSerial: 1, punchedAt: -1 }),
        db.collection(COLLECTIONS.STAFF_ATTENDANCE_RECORDS).createIndex({ id: 1 }, { unique: true }),
        db.collection(COLLECTIONS.STAFF_ATTENDANCE_RECORDS).createIndex({ date: 1, teacherId: 1 }, { unique: true }),
        db.collection(COLLECTIONS.STAFF_ATTENDANCE_RECORDS).createIndex({ date: -1, staffCategory: 1 }),
      ]);
    })().catch((err) => {
      globalThis.__mongoIndexesPromise = undefined;
      console.error('MongoDB index setup error:', err);
    });
  }
  await globalThis.__mongoIndexesPromise;
}

export async function getDb(): Promise<Db> {
  if (!isMongoConfigured()) {
    return getLocalDb();
  }
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  await ensureIndexes(db);
  return db;
}

export async function bumpSyncVersion(db: Db, area: string): Promise<number> {
  const now = new Date().toISOString();
  const res = await db.collection<{ _id: string; version: number; updatedAt: string; areas: Record<string, string> }>(
    COLLECTIONS.SYNC_META
  ).findOneAndUpdate(
    { _id: 'global' },
    {
      $inc: { version: 1 },
      $set: {
        updatedAt: now,
        [`areas.${area}`]: now,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  return res?.version ?? 1;
}

export async function getSyncMeta(
  db: Db
): Promise<{ version: number; updatedAt: string; areas: Record<string, string> }> {
  const doc = await db
    .collection<{ _id: string; version?: number; updatedAt?: string; areas?: Record<string, string> }>(
      COLLECTIONS.SYNC_META
    )
    .findOne({ _id: 'global' });
  return {
    version: doc?.version ?? 0,
    updatedAt: doc?.updatedAt ?? new Date(0).toISOString(),
    areas: doc?.areas || {},
  };
}
