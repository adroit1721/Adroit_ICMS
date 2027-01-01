import {
  AcademicClass,
  AcademicEvent,
  AdmissionApplication,
  AdmissionFormConfig,
  CMSConfig,
  InstituteRules,
  MfsGatewayConfig,
  SmsGatewayConfig,
  Student,
  StudentInvoice,
  Subject,
} from '@/lib/types';

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface ShellResponse {
  session: {
    userId: string;
    portal: 'admin' | 'teacher' | 'student';
    role: string;
    username?: string;
    isHeadOfInstitution?: boolean;
  } | null;
  dbStatus: {
    mongoConfigured: boolean;
    mongoConnected: boolean;
    localDbActive?: boolean;
    storageMode?: 'mongodb' | 'local';
    cloudinaryConfigured: boolean;
    needsInitialSetup: boolean;
    syncVersion: number;
    lastUpdatedAt: string;
    error?: string;
  };
  settings: {
    cmsConfig: CMSConfig;
    instituteRules: InstituteRules;
    admissionFormConfig: AdmissionFormConfig;
    mfsConfig: MfsGatewayConfig;
    smsConfig: SmsGatewayConfig;
  };
  taxonomy: {
    academicClasses: AcademicClass[];
    subjects: Subject[];
    events: AcademicEvent[];
  };
  counts: {
    activeStudents: number;
    totalTeachers: number;
    publishedNotices: number;
    pendingAdmissions: number;
    pendingLeaveRequests: number;
  };
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'include',
    signal,
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchShell(signal?: AbortSignal): Promise<ShellResponse> {
  return fetchJson<ShellResponse>('/api/shell', signal);
}

export function fetchPaginatedStudents(
  params: {
    page?: number;
    limit?: number;
    q?: string;
    className?: string;
    sectionName?: string;
    group?: string;
    shift?: string;
    status?: string;
    batchCycle?: string;
  } = {},
  signal?: AbortSignal
): Promise<PaginatedResult<Student>> {
  return fetchJson<PaginatedResult<Student>>(
    `/api/students/list${buildQuery(params)}`,
    signal
  );
}

export function fetchPaginatedAdmissions(
  params: {
    page?: number;
    limit?: number;
    q?: string;
    status?: string;
    grade?: string;
    year?: string;
    type?: 'new' | 're-admission';
  } = {},
  signal?: AbortSignal
): Promise<PaginatedResult<AdmissionApplication>> {
  return fetchJson<PaginatedResult<AdmissionApplication>>(
    `/api/admissions/list${buildQuery(params)}`,
    signal
  );
}

export function fetchPaginatedInvoices(
  params: {
    page?: number;
    limit?: number;
    q?: string;
    month?: string;
    status?: string;
    className?: string;
    studentId?: string;
  } = {},
  signal?: AbortSignal
): Promise<PaginatedResult<StudentInvoice>> {
  return fetchJson<PaginatedResult<StudentInvoice>>(
    `/api/billing/invoices/list${buildQuery(params)}`,
    signal
  );
}
