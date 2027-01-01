/**
 * Single source of truth for back-office Role-Based Access Control (RBAC).
 * Zero framework or database imports so it can run safely in browser, API routes, and Node tests.
 */

export type AdminTabId =
  | 'dashboard'
  | 'cms'
  | 'academics'
  | 'students'
  | 'attendance'
  | 'teachers'
  | 'admissions'
  | 'examinations'
  | 'documents'
  | 'billing'
  | 'sms'
  | 'system';

export type AdminRoleName =
  | 'Admin'
  | 'Institute Manager'
  | 'Accountant'
  | 'Exam Controller';

export interface AdminPermissionItem {
  id: AdminTabId;
  label: string;
  description: string;
}

export const ALL_ADMIN_PERMISSION_ITEMS: readonly AdminPermissionItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Overview metrics and institute status summary',
  },
  {
    id: 'cms',
    label: 'Website CMS',
    description: 'Homepage, branding, notices, leadership cards, and footer',
  },
  {
    id: 'academics',
    label: 'Institute Setup',
    description: 'Academic years, HSC sessions, classes, subjects, and routines',
  },
  {
    id: 'students',
    label: 'Student Management',
    description: 'Student directory, admission edits, transfers, and promotions',
  },
  {
    id: 'attendance',
    label: 'Daily Attendance',
    description: 'Student roll-call, staff attendance register, and leave approvals',
  },
  {
    id: 'teachers',
    label: 'Teachers & Staff',
    description: 'Faculty/staff directory, assignments, and profiles',
  },
  {
    id: 'admissions',
    label: 'Admissions',
    description: 'Online applications, admit cards, exams, and merit list',
  },
  {
    id: 'examinations',
    label: 'Examination',
    description: 'Create/edit/delete exams, marks entry, tabulation, and results',
  },
  {
    id: 'documents',
    label: 'Document Studio',
    description: 'ID cards, certificates, testimonials, and print templates',
  },
  {
    id: 'billing',
    label: 'Billing & MFS API',
    description: 'Invoices, fee heads, payments, waivers, and cashbook reports',
  },
  {
    id: 'sms',
    label: 'SMS Management',
    description: 'Bulk SMS broadcasts and delivery history logs',
  },
  {
    id: 'system',
    label: 'Settings & Users',
    description: 'Super Admin settings, RBAC users, and optional biometric config',
  },
] as const;

export const ALL_ADMIN_TAB_IDS: readonly AdminTabId[] = ALL_ADMIN_PERMISSION_ITEMS.map((i) => i.id);

const VALID_TAB_SET: ReadonlySet<string> = new Set(ALL_ADMIN_TAB_IDS);

export const ASSIGNABLE_ADMIN_ROLES: readonly AdminRoleName[] = [
  'Institute Manager',
  'Accountant',
  'Exam Controller',
  'Admin',
] as const;

/**
 * Default module permissions per back-office role (strict least-privilege).
 * Super Admin (`Admin`) always holds full access to every module.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<AdminRoleName, readonly AdminTabId[]> = {
  Admin: ALL_ADMIN_TAB_IDS,
  'Institute Manager': ['students', 'documents', 'cms'],
  Accountant: ['billing'],
  'Exam Controller': ['examinations'],
};

export function sanitizePermissionList(raw: unknown): AdminTabId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AdminTabId>();
  const out: AdminTabId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_TAB_SET.has(item)) {
      const id = item as AdminTabId;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

/**
 * Resolves the effective list of permitted Admin tabs for a back-office user.
 * - `Admin` (Super Admin) always receives every module.
 * - Non-Admin roles use `customPermissions` when explicitly stored (even if empty),
 *   otherwise fall back to `DEFAULT_ROLE_PERMISSIONS[role]`.
 */
export function resolveEffectivePermissions(
  role?: string | null,
  customPermissions?: readonly string[] | null
): AdminTabId[] {
  if (role === 'Admin') {
    return [...ALL_ADMIN_TAB_IDS];
  }
  if (Array.isArray(customPermissions)) {
    // Non-Admin users cannot be granted `system` (Settings & Users) via checkbox override
    return sanitizePermissionList(customPermissions).filter((id) => id !== 'system');
  }
  if (role && role in DEFAULT_ROLE_PERMISSIONS) {
    return [...DEFAULT_ROLE_PERMISSIONS[role as AdminRoleName]];
  }
  return [];
}

export function canAccessAdminTab(
  role: string | null | undefined,
  customPermissions: readonly string[] | null | undefined,
  tabId: AdminTabId
): boolean {
  return resolveEffectivePermissions(role, customPermissions).includes(tabId);
}

export function getDefaultLandingTab(
  role?: string | null,
  customPermissions?: readonly string[] | null
): AdminTabId | null {
  const perms = resolveEffectivePermissions(role, customPermissions);
  return perms[0] ?? null;
}

export function getPermissionLabel(tabId: AdminTabId): string {
  return ALL_ADMIN_PERMISSION_ITEMS.find((p) => p.id === tabId)?.label || tabId;
}

export type MutationRequirement = 'super_admin' | AdminTabId;

const MUTATION_MODULE_MAP: Record<string, MutationRequirement> = {
  // Super Admin only — never assignable to other roles
  addAdminUser: 'super_admin',
  updateAdminUser: 'super_admin',
  deleteAdminUser: 'super_admin',
  resetOperationalData: 'super_admin',
  updateMfsConfig: 'super_admin',
  updateSmsConfig: 'super_admin',
  updateInstituteRules: 'super_admin',
  seedNctbPresets: 'super_admin',

  // Website CMS
  updateCMSConfig: 'cms',
  toggleAdmissionBadge: 'cms',
  toggleResultsBadge: 'cms',
  toggleEmergencyAlert: 'cms',
  addNotice: 'cms',
  deleteNotice: 'cms',

  // Institute Setup (Academics)
  syncSchoolAcademicYearToClasses: 'academics',
  syncCollegeSessionsToClasses: 'academics',
  addAcademicEvent: 'academics',
  updateAcademicEvent: 'academics',
  deleteAcademicEvent: 'academics',
  addAcademicClass: 'academics',
  updateAcademicClass: 'academics',
  deleteAcademicClass: 'academics',
  addSubject: 'academics',
  updateSubject: 'academics',
  cloneSubjectsToClass: 'academics',
  bulkAddSubjects: 'academics',
  deleteSubject: 'academics',
  saveClassRoutine: 'academics',
  copyClassRoutineDay: 'academics',
  cloneSessionStructure: 'academics',
  updateAcademicSessions: 'academics',

  // Teachers & Staff
  addTeacher: 'teachers',
  updateTeacher: 'teachers',
  deleteTeacher: 'teachers',

  // Student Management
  addStudent: 'students',
  bulkAddStudents: 'students',
  updateStudent: 'students',
  deleteStudent: 'students',
  bulkDeleteStudents: 'students',
  markStudentsTransferred: 'students',
  restoreTransferredStudents: 'students',
  promoteStudents: 'students',
  graduateStudents: 'students',
  bulkUpdateStudentSubjects: 'students',
  approveStudentUpdate: 'students',
  rejectStudentUpdate: 'students',
  bulkAssignStudentGroups: 'students',

  // Admissions
  addAdmissionApplication: 'admissions',
  updateAdmissionFormConfig: 'admissions',
  announceAdmissionIntake: 'admissions',
  setAdmissionIntakeStatus: 'admissions',
  bulkImportAdmissions: 'admissions',
  updateAdmissionApplication: 'admissions',
  updateAdmissionStatus: 'admissions',
  deleteAdmissionApplication: 'admissions',
  issueAdmissionAdmitCards: 'admissions',
  saveAdmissionExamScores: 'admissions',
  publishAdmissionMeritList: 'admissions',
  admitApplicantToClass: 'admissions',
  updateClassIntakeConfig: 'admissions',

  // Examinations
  createExam: 'examinations',
  updateExam: 'examinations',
  deleteExam: 'examinations',
  updateExamRoutineItem: 'examinations',
  sendMarksToTabulation: 'examinations',
  bulkSendMarksToTabulation: 'examinations',
  recallMarksFromTabulation: 'examinations',
  saveExamTabulation: 'examinations',
  setExaminerAssignment: 'examinations',
  removeExaminerAssignment: 'examinations',
  lockExamRoster: 'examinations',
  unlockExamRoster: 'examinations',
  saveMarkEntries: 'examinations',

  // Billing & MFS API
  createInvoice: 'billing',
  generateBulkInvoices: 'billing',
  verifyAdmissionPaymentAndFinalize: 'billing',
  recordFeePayment: 'billing',

  // SMS Management
  sendSmsBroadcast: 'sms',
};

/**
 * Returns the module required to execute a back-office mutation action.
 * Defaults to `'super_admin'` (fail-closed) for any unmapped action.
 */
export function getRequiredModuleForMutation(action: string): MutationRequirement {
  return MUTATION_MODULE_MAP[action] || 'super_admin';
}
