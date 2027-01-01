'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  LayoutTemplate,
  Lock,
  Megaphone,
  Palette,
  PenTool,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { fetchPaginatedAdmissions, PaginatedResult } from '@/lib/api/domain-client';
import {
  formatGroupSectionDisplay,
  getAvailableAdmissionSessions,
  getEffectiveSectionsForClassGroup,
  isSingleBatchCohort,
  resolveClassForAdmissionSession,
} from '@/lib/academic-helpers';
import {
  AcademicClass,
  AcademicGroup,
  AdmissionApplication,
  AdmissionDocumentSignatory,
  AdmissionFeeItem,
  AdmissionPostSubmitConfig,
  AdmissionSignatoriesConfig,
  AdmitCardTemplateConfig,
  GenderType,
  ReligionGroup,
  ShiftType,
  SignatoryDesignationPreset,
  Student,
  StudentFieldRequirement,
  StudentInvoice,
  StudentSchemaConfig,
} from '@/lib/types';
import {
  ADMISSION_CONTROLLABLE_SCHEMA_FIELDS,
  ADMISSION_LOCKED_REQUIRED_KEYS,
  ADMISSION_SIS_ONLY_FIELD_KEYS,
  DEFAULT_ADMISSION_SCHEMA_CONFIG,
  getEffectiveAdmissionSchema,
  getEffectiveStudentSchema,
  getNextStudentSystemIdFromStudents,
  resolveAcademicYearDigits,
} from '@/lib/student-schema';
import { DEFAULT_ADMISSION_FORM_CONFIG } from '@/lib/defaults';
import StudentSchemaAdmissionForm from '@/components/common/StudentSchemaAdmissionForm';
import AdmissionApplicationSlipModal from '@/components/common/AdmissionApplicationSlipModal';
import DualCopyPaymentReceiptModal from '@/components/common/DualCopyPaymentReceiptModal';
import AdmissionAdmitCardModal, {
  AdmitCardSheet,
  BulkAdmitCardPrintModal,
} from '@/components/common/AdmissionAdmitCardModal';

const SIGNATORY_DESIGNATION_PRESETS: SignatoryDesignationPreset[] = [
  'Principal',
  'Headmaster',
  'Acting Headmaster',
  'Vice Principal',
  'Admission Coordinator',
  'Convener, Admission Committee',
  'Controller of Examinations',
  'Custom',
];

function parseCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

interface MfsCapabilitiesState {
  bkashLive: boolean;
  nagadLive: boolean;
  rocketLive: boolean;
  smsLive: boolean;
  anyLiveGateway: boolean;
}

export default function AdmissionsTab() {
  const { isHydrated } = useERPStore();
  return <AdmissionsTabInner key={isHydrated ? 'hydrated' : 'ssr'} />;
}

function AdmissionsTabInner() {
  const {
    state,
    dbStatus,
    refreshFromServer,
    updateAdmissionStatus,
    updateAdmissionApplication,
    deleteAdmissionApplication,
    bulkImportAdmissions,
    admitApplicantToClass,
    updateAdmissionFormConfig,
    announceAdmissionIntake,
    setAdmissionIntakeStatus,
    updateClassIntakeConfig,
    verifyAdmissionPaymentAndFinalize,
    issueAdmissionAdmitCards,
    saveAdmissionExamScores,
    publishAdmissionMeritList,
  } = useERPStore();
  const {
    admissions,
    academicClasses,
    admissionFormConfig,
    students,
    subjects,
    instituteRules,
    cmsConfig,
    mfsConfig,
    invoices,
  } = state;

  const [subTab, setSubTab] = useState<
    're-admission' | 'queue' | 'exam-merit' | 'intake' | 'form-design'
  >('re-admission');
  const [admissionFilter, setAdmissionFilter] = useState<
    'all' | 'Approved' | 'Under Review' | 'Pending' | 'Admitted'
  >('all');
  const [queuePage, setQueuePage] = useState(1);
  const QUEUE_PER_PAGE = 25;
  const [debouncedQueueSearch, setDebouncedQueueSearch] = useState('');
  const [queuePagedData, setQueuePagedData] =
    useState<PaginatedResult<AdmissionApplication> | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [reAdmissionFilter, setReAdmissionFilter] = useState<
    'all' | 'Pending Re-admission' | 'Submitted' | 'Completed'
  >('all');
  const [reAdmissionYearFilter, setReAdmissionYearFilter] = useState<string>('ALL');
  const [queueYearFilter, setQueueYearFilter] = useState<string>('ALL');
  const [reAdmissionSearch, setReAdmissionSearch] = useState('');
  const [queueSearch, setQueueSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Active modals
  const [editingApp, setEditingApp] = useState<AdmissionApplication | null>(null);
  const [reAdmissionStudent, setReAdmissionStudent] = useState<Student | null>(null);
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [admitCardApp, setAdmitCardApp] = useState<AdmissionApplication | null>(null);
  const [bulkAdmitApps, setBulkAdmitApps] = useState<AdmissionApplication[] | null>(null);
  const [previewAdmitApp, setPreviewAdmitApp] = useState<AdmissionApplication | null>(null);
  const [slipModal, setSlipModal] = useState<{
    application: AdmissionApplication;
    invoice?: StudentInvoice | null;
  } | null>(null);
  const [receiptModal, setReceiptModal] = useState<{
    application?: AdmissionApplication | null;
    invoice?: StudentInvoice | null;
  } | null>(null);
  const [verifyingAppId, setVerifyingAppId] = useState<string | null>(null);

  // Direct admit-to-class modal
  const [admittingApp, setAdmittingApp] = useState<AdmissionApplication | null>(null);
  const [targetClass, setTargetClass] = useState(academicClasses[0]?.name || 'Class 6');
  const [targetSection, setTargetSection] = useState(academicClasses[0]?.sections[0] || 'Common');
  const [targetShift, setTargetShift] = useState<ShiftType>('Morning');
  const [targetGroup, setTargetGroup] = useState<AcademicGroup>('General');
  const [targetRoll, setTargetRoll] = useState(students.length + 1);
  const [targetStudentId, setTargetStudentId] = useState('');
  const [admitError, setAdmitError] = useState<string | null>(null);

  // Class intake draft state
  const [intakeDrafts, setIntakeDrafts] = useState<Record<string, Partial<AcademicClass>>>({});
  const [savingIntakeId, setSavingIntakeId] = useState<string | null>(null);
  const [mfsCaps, setMfsCaps] = useState<MfsCapabilitiesState | null>(null);

  useEffect(() => {
    fetch('/api/payments/mfs', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; capabilities?: MfsCapabilitiesState } | null) => {
        if (data?.ok && data.capabilities) {
          setMfsCaps(data.capabilities);
        }
      })
      .catch(() => undefined);
  }, []);

  const studentIdPrefix = instituteRules?.studentIdPrefix || 'AG';
  const activeAcademicYear = instituteRules?.activeAcademicYear || String(new Date().getFullYear());
  const sessionList = useMemo(
    () =>
      getAvailableAdmissionSessions(
        instituteRules,
        admissionFormConfig.intakeAnnouncement,
        academicClasses.map((c) => c.intakeYear || c.activeCycle)
      ),
    [instituteRules, admissionFormConfig.intakeAnnouncement, academicClasses]
  );
  const previewStudentId = getNextStudentSystemIdFromStudents(
    students,
    studentIdPrefix,
    activeAcademicYear
  );

  // Intake Announcement & Promotion-Triggered Admission Window state
  const currentIntakeAnn = admissionFormConfig.intakeAnnouncement;
  const defaultNextIntakeYear = /^\d{4}$/.test(activeAcademicYear)
    ? String(Number(activeAcademicYear) + 1)
    : activeAcademicYear;
  const uniqueClassNames = useMemo(
    () => Array.from(new Set(academicClasses.map((c) => c.name))),
    [academicClasses]
  );
  const [annTargetYear, setAnnTargetYear] = useState<string>(
    currentIntakeAnn?.targetAcademicYear || defaultNextIntakeYear
  );
  const [annTitle, setAnnTitle] = useState<string>(
    currentIntakeAnn?.title ||
      `Academic Session ${currentIntakeAnn?.targetAcademicYear || defaultNextIntakeYear} — Admission & Re-Admission Intake`
  );
  const [annNoticeText, setAnnNoticeText] = useState<string>(
    currentIntakeAnn?.noticeText ||
      'New admission & promoted student re-admission intake schedule. Online applications unlock automatically when Annual Promotion is triggered.'
  );
  const [annDeadline, setAnnDeadline] = useState<string>(
    currentIntakeAnn?.applicationDeadline || ''
  );
  const [annOpenClasses, setAnnOpenClasses] = useState<string[]>(
    currentIntakeAnn?.openNewClasses?.length
      ? currentIntakeAnn.openNewClasses
      : academicClasses
          .filter((c) => c.openForNewAdmission !== false)
          .map((c) => c.name)
          .filter((v, i, arr) => arr.indexOf(v) === i)
  );
  const [annAutoOpen, setAnnAutoOpen] = useState<boolean>(
    currentIntakeAnn?.autoOpenOnPromotion ?? true
  );
  const [annOpenReAdm, setAnnOpenReAdm] = useState<boolean>(
    currentIntakeAnn?.openReAdmissionOnPromotion ?? true
  );
  const [annPublishNotice, setAnnPublishNotice] = useState<boolean>(true);
  const [annBusy, setAnnBusy] = useState<boolean>(false);

  // Written Exam & Merit List sub-tab state
  const defaultExamClass = useMemo(() => {
    return (
      academicClasses.find((c) => c.screeningMethod === 'written_exam')?.name ||
      academicClasses.find((c) => c.name === 'Class 6')?.name ||
      academicClasses[0]?.name ||
      'Class 6'
    );
  }, [academicClasses]);

  const [examFilterYear, setExamFilterYear] = useState<string>('ALL');
  const [examFilterGrade, setExamFilterGrade] = useState<string>(defaultExamClass);
  const [examDateInput, setExamDateInput] = useState('');
  const [examTimeInput, setExamTimeInput] = useState('10:00 AM – 12:00 PM');
  const [examVenueInput, setExamVenueInput] = useState('Main Campus Examination Center');
  const [examRoomInput, setExamRoomInput] = useState('Hall 101');
  const [startRollInput, setStartRollInput] = useState(1001);
  const [meritSeatLimit, setMeritSeatLimit] = useState(50);
  const [meritWaitingLimit, setMeritWaitingLimit] = useState(20);
  const [meritPassMarks, setMeritPassMarks] = useState(40);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, { written?: string; viva?: string }>>({});
  const [examBusy, setExamBusy] = useState<'issue' | 'save' | 'publish' | null>(null);

  const selectedExamClassObj = useMemo(() => {
    return resolveClassForAdmissionSession(
      academicClasses,
      examFilterGrade,
      examFilterYear !== 'ALL' ? examFilterYear : undefined,
      instituteRules
    );
  }, [academicClasses, examFilterGrade, examFilterYear, instituteRules]);

  const examCandidates = useMemo(() => {
    return admissions
      .filter((a) => {
        if (a.applicationType === 're-admission') return false;
        if (examFilterGrade && examFilterGrade !== 'ALL' && a.grade !== examFilterGrade) return false;
        if (examFilterYear !== 'ALL' && a.targetAcademicYear && a.targetAcademicYear !== examFilterYear) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.meritRank && b.meritRank) return a.meritRank - b.meritRank;
        if (a.meritRank) return -1;
        if (b.meritRank) return 1;
        if ((b.totalScore ?? -1) !== (a.totalScore ?? -1)) {
          return (b.totalScore ?? -1) - (a.totalScore ?? -1);
        }
        return (a.testRollNumber || a.applicationCode).localeCompare(b.testRollNumber || b.applicationCode);
      });
  }, [admissions, examFilterGrade, examFilterYear]);

  // Custom form, field matrix, instructions, signatories & admit card designer state
  const [designSection, setDesignSection] = useState<'fields' | 'instructions' | 'admit'>('fields');
  const [formHeading, setFormHeading] = useState(admissionFormConfig.heading);
  const [formInstructions, setFormInstructions] = useState(admissionFormConfig.instructions);
  const [formSignatoryName, setFormSignatoryName] = useState(admissionFormConfig.signatoryName);
  const [formSignatoryTitle, setFormSignatoryTitle] = useState(admissionFormConfig.signatoryTitle);
  const [customFields, setCustomFields] = useState(admissionFormConfig.customFields);
  const [newFieldLabel, setNewFieldLabel] = useState('');

  const sisMasterSchema = useMemo(
    () => getEffectiveStudentSchema(instituteRules),
    [instituteRules]
  );

  const [admissionSchemaConfig, setAdmissionSchemaConfig] = useState<StudentSchemaConfig>(() =>
    getEffectiveAdmissionSchema(admissionFormConfig, instituteRules)
  );

  const [postSubmitInstructions, setPostSubmitInstructions] = useState<AdmissionPostSubmitConfig>(() => ({
    ...DEFAULT_ADMISSION_FORM_CONFIG.postSubmitInstructions!,
    ...(admissionFormConfig.postSubmitInstructions || {}),
  }));

  const [signatories, setSignatories] = useState<AdmissionSignatoriesConfig>(() => ({
    applicationForm: {
      ...DEFAULT_ADMISSION_FORM_CONFIG.signatories!.applicationForm,
      personName:
        admissionFormConfig.signatories?.applicationForm?.personName ||
        admissionFormConfig.signatoryName ||
        cmsConfig.principalName ||
        'Head of Institution',
      ...(admissionFormConfig.signatories?.applicationForm || {}),
    },
    admitCard: {
      ...DEFAULT_ADMISSION_FORM_CONFIG.signatories!.admitCard,
      ...(admissionFormConfig.signatories?.admitCard || {}),
    },
    paymentReceipt: {
      ...DEFAULT_ADMISSION_FORM_CONFIG.signatories!.paymentReceipt,
      ...(admissionFormConfig.signatories?.paymentReceipt || {}),
    },
  }));

  const [admitCardTemplate, setAdmitCardTemplate] = useState<AdmitCardTemplateConfig>(() => {
    const base = DEFAULT_ADMISSION_FORM_CONFIG.admitCardTemplate!;
    const raw = (admissionFormConfig.admitCardTemplate || {}) as Omit<
      Partial<AdmitCardTemplateConfig>,
      'paperLayout' | 'borderStyle' | 'accentColor'
    > & {
      paperLayout?: string;
      borderStyle?: string;
      accentColor?: string;
    };
    const normalizedLayout: AdmitCardTemplateConfig['paperLayout'] =
      raw.paperLayout === 'two-up-a4' || raw.paperLayout === 'a4-double'
        ? 'two-up-a4'
        : 'single-a4';
    const normalizedBorder: AdmitCardTemplateConfig['borderStyle'] =
      raw.borderStyle === 'classic' || raw.borderStyle === 'modern-clean'
        ? 'classic'
        : raw.borderStyle === 'minimal'
        ? 'minimal'
        : 'double';
    const normalizedAccent: AdmitCardTemplateConfig['accentColor'] =
      raw.accentColor === 'maroon' || raw.accentColor === 'navy' || raw.accentColor === 'emerald'
        ? raw.accentColor
        : 'slate';
    const rawOp = Number(raw.watermarkOpacity ?? base.watermarkOpacity);
    const normalizedOp = rawOp > 0 && rawOp <= 1 ? Math.round(rawOp * 100) : Math.round(rawOp || 6);
    return {
      ...base,
      ...raw,
      paperLayout: normalizedLayout,
      borderStyle: normalizedBorder,
      accentColor: normalizedAccent,
      watermarkOpacity: Math.min(18, Math.max(2, normalizedOp)),
      instructions:
        Array.isArray(raw.instructions) && raw.instructions.length > 0
          ? raw.instructions
          : base.instructions,
    };
  });
  const [newAdmitInstruction, setNewAdmitInstruction] = useState('');

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const getNextRollForClassSection = (clsName: string, secName: string) => {
    const rolls = students
      .filter((s) => s.className === clsName && s.sectionName === secName)
      .map((s) => s.rollNumber);
    return Math.max(0, ...rolls) + 1;
  };

  // Promoted & Re-admission cohort detection
  const promotedCohortStudents = useMemo(() => {
    return students
      .filter((s) => Boolean(s.reAdmissionState && s.reAdmissionState.status !== 'None'))
      .sort((a, b) => {
        const order: Record<string, number> = {
          'Pending Re-admission': 0,
          Submitted: 1,
          Completed: 2,
        };
        const aRank = order[a.reAdmissionState?.status || 'Completed'] ?? 3;
        const bRank = order[b.reAdmissionState?.status || 'Completed'] ?? 3;
        if (aRank !== bRank) return aRank - bRank;
        return (a.reAdmissionState?.targetRollNumber || a.rollNumber) - (b.reAdmissionState?.targetRollNumber || b.rollNumber);
      });
  }, [students]);

  const filteredPromotedCohort = useMemo(() => {
    const q = reAdmissionSearch.trim().toLowerCase();
    return promotedCohortStudents.filter((s) => {
      const rs = s.reAdmissionState;
      const matchesStatus =
        reAdmissionFilter === 'all' ? true : rs?.status === reAdmissionFilter;
      if (!matchesStatus) return false;
      if (reAdmissionYearFilter !== 'ALL') {
        const matchesYear =
          rs?.targetAcademicYear === reAdmissionYearFilter ||
          rs?.sourceAcademicYear === reAdmissionYearFilter;
        if (!matchesYear) return false;
      }
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.systemId.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        String(rs?.sourceRollNumber || s.rollNumber).includes(q) ||
        String(rs?.targetClassName || '').toLowerCase().includes(q)
      );
    });
  }, [promotedCohortStudents, reAdmissionFilter, reAdmissionYearFilter, reAdmissionSearch]);

  const pendingReAdmissionCount = promotedCohortStudents.filter(
    (s) => s.reAdmissionState?.status === 'Pending Re-admission'
  ).length;
  const submittedReAdmissionCount = promotedCohortStudents.filter(
    (s) => s.reAdmissionState?.status === 'Submitted'
  ).length;
  const completedReAdmissionCount = promotedCohortStudents.filter(
    (s) => s.reAdmissionState?.status === 'Completed'
  ).length;
  const pendingVerificationCount = admissions.filter(
    (a) => a.paymentSummary?.paymentStatus === 'Pending Verification'
  ).length;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQueueSearch(queueSearch.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [queueSearch]);

  useEffect(() => {
    if (subTab !== 'queue') return;
    const ac = new AbortController();
    setQueueLoading(true);
    fetchPaginatedAdmissions(
      {
        page: queuePage,
        limit: QUEUE_PER_PAGE,
        status: admissionFilter !== 'all' ? admissionFilter : undefined,
        year: queueYearFilter !== 'ALL' ? queueYearFilter : undefined,
        q: debouncedQueueSearch || undefined,
      },
      ac.signal
    )
      .then((res) => {
        setQueuePagedData(res);
      })
      .catch(() => {
        // Ignore aborts; falls back cleanly to in-memory filtered list
      })
      .finally(() => {
        if (!ac.signal.aborted) setQueueLoading(false);
      });
    return () => ac.abort();
  }, [
    subTab,
    queuePage,
    admissionFilter,
    queueYearFilter,
    debouncedQueueSearch,
    dbStatus.syncVersion,
  ]);

  const newAdmissions = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return admissions.filter((a) => {
      const matchesStatus = admissionFilter === 'all' ? true : a.status === admissionFilter;
      if (!matchesStatus) return false;
      if (queueYearFilter !== 'ALL' && a.targetAcademicYear !== queueYearFilter) return false;
      if (!q) return true;
      return (
        a.applicantName.toLowerCase().includes(q) ||
        a.applicationCode.toLowerCase().includes(q) ||
        (a.phone || '').toLowerCase().includes(q) ||
        a.grade.toLowerCase().includes(q) ||
        (a.paymentSummary?.trxId || '').toLowerCase().includes(q)
      );
    });
  }, [admissions, admissionFilter, queueYearFilter, queueSearch]);

  const totalQueueCount = queuePagedData ? queuePagedData.total : newAdmissions.length;
  const totalQueuePages = queuePagedData
    ? queuePagedData.totalPages
    : Math.max(1, Math.ceil(newAdmissions.length / QUEUE_PER_PAGE));
  const safeQueuePage = Math.min(queuePage, totalQueuePages);
  const displayedQueueAdmissions = queuePagedData
    ? queuePagedData.items
    : newAdmissions.slice((safeQueuePage - 1) * QUEUE_PER_PAGE, safeQueuePage * QUEUE_PER_PAGE);

  const findAppAndInvoiceForStudent = (stu: Student) => {
    const app =
      (stu.reAdmissionState?.applicationId
        ? admissions.find((a) => a.id === stu.reAdmissionState?.applicationId)
        : undefined) ||
      admissions.find((a) => a.linkedStudentId === stu.id && a.applicationType === 're-admission');
    const inv = app
      ? (app.paymentSummary?.invoiceId
          ? invoices.find((i) => i.id === app.paymentSummary?.invoiceId)
          : undefined) || invoices.find((i) => i.applicationId === app.id)
      : undefined;
    return { app: app || null, inv: inv || null };
  };

  const findInvoiceForApp = (app: AdmissionApplication): StudentInvoice | null => {
    return (
      (app.paymentSummary?.invoiceId
        ? invoices.find((i) => i.id === app.paymentSummary?.invoiceId)
        : undefined) ||
      invoices.find((i) => i.applicationId === app.id) ||
      null
    );
  };

  const handleVerifyMfsAndFinalize = async (app: AdmissionApplication) => {
    setVerifyingAppId(app.id);
    try {
      const channel = app.paymentSummary?.paymentChannel || 'Cash';
      const res = await verifyAdmissionPaymentAndFinalize({
        applicationId: app.id,
        markPaid: true,
        paymentChannel: channel,
        trxId: app.paymentSummary?.trxId,
      });
      if (!res.ok) {
        showToast(res.error || 'Failed to record fee payment.');
        return;
      }
      const payload = res.data as
        | { application?: AdmissionApplication; invoice?: StudentInvoice | null }
        | undefined;
      const updatedApp = payload?.application || app;
      const actionLabel = channel === 'Cash' ? 'Cash payment received' : `${channel} payment verified`;
      const admitNote = updatedApp.admitCardIssued
        ? ` Admit Card unlocked (${updatedApp.testRollNumber || 'Ready'}).`
        : '';
      showToast(
        `${actionLabel} & settled billing ledger for ${app.applicantName} (${app.applicationCode}).${admitNote}`
      );
      if (payload?.application || payload?.invoice) {
        setReceiptModal({
          application: updatedApp,
          invoice: payload.invoice || findInvoiceForApp(app),
        });
      }
    } finally {
      setVerifyingAppId(null);
    }
  };

  const handleDownloadApplicantTemplate = () => {
    const csv = [
      'applicantName,gender,fatherName,motherName,phone,grade,group,religionGroup,score',
      'Nafisa Tabassum,Female,Kamrul Hasan,Salma Begum,01711223344,Class 9,Science,Islam,94/100',
      'Arnob Chakraborty,Male,Subir Chakraborty,Mita Chakraborty,01811223344,Class 10,Science,Hinduism,91/100',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'admission_applicants_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportApplicantsCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) return;

      const imported = lines.slice(1).map((line) => {
        const cols = parseCsvRow(line);
        const rawGender = (cols[1] || '').trim().toLowerCase();
        const gender: GenderType = rawGender === 'female' ? 'Female' : 'Male';
        return {
          applicantName: cols[0] || 'Unnamed Applicant',
          gender,
          fatherName: cols[2] || '',
          motherName: cols[3] || '',
          phone: cols[4] || '',
          grade: cols[5] || academicClasses[0]?.name || 'Class 6',
          group: (cols[6] as AcademicGroup) || 'General',
          religionGroup: (cols[7] as ReligionGroup) || 'Islam',
          score: cols[8] || 'Awaiting Assessment',
        };
      });
      const count = bulkImportAdmissions(imported);
      showToast(`Imported ${count} applicant record(s) from CSV sheet.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveEditApplicant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    updateAdmissionApplication(editingApp.id, editingApp);
    setEditingApp(null);
    showToast(`Applicant "${editingApp.applicantName}" updated.`);
  };

  const handleConfirmAdmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!admittingApp) return;

    const trimmedCustomId = targetStudentId.replace(/[\s-]/g, '').trim().toUpperCase();
    if (trimmedCustomId) {
      const isDuplicate = students.some(
        (s) => (s.systemId || '').replace(/[\s-]/g, '').trim().toUpperCase() === trimmedCustomId
      );
      if (isDuplicate) {
        setAdmitError(
          `Student ID "${trimmedCustomId}" is already assigned. Choose a unique ID or leave blank to auto-generate.`
        );
        return;
      }
    }

    const rollTaken = students.some(
      (s) =>
        s.status === 'Active' &&
        s.className === targetClass &&
        s.sectionName === targetSection &&
        s.rollNumber === targetRoll
    );
    if (rollTaken) {
      setAdmitError(
        `Roll #${targetRoll} is already assigned in ${targetClass} (${targetSection}). Choose an unused roll number.`
      );
      return;
    }
    setAdmitError(null);
    const enrolled = admitApplicantToClass({
      applicationId: admittingApp.id,
      className: targetClass,
      sectionName: targetSection,
      shift: targetShift,
      group: targetGroup,
      rollNumber: targetRoll,
      systemId: trimmedCustomId || undefined,
    });
    setAdmittingApp(null);
    setTargetStudentId('');
    if (enrolled) {
      showToast(
        `${enrolled.fullName} admitted to ${targetClass} (${formatGroupSectionDisplay(
          targetGroup,
          targetSection
        )}) with Roll #${targetRoll} & ID ${enrolled.systemId}.`
      );
    }
  };

  const handleSyncAdmissionFieldsFromSis = () => {
    const syncedFields: Record<string, StudentFieldRequirement> = {
      ...DEFAULT_ADMISSION_SCHEMA_CONFIG.fields,
    };
    for (const [k, v] of Object.entries(sisMasterSchema.fields)) {
      if (ADMISSION_SIS_ONLY_FIELD_KEYS.has(k as never)) continue;
      if (v === 'required' || v === 'optional' || v === 'hidden') {
        syncedFields[k] = v;
      }
    }
    for (const locked of ADMISSION_LOCKED_REQUIRED_KEYS) {
      syncedFields[locked] = 'required';
    }
    setAdmissionSchemaConfig({
      fields: syncedFields,
      customFields: sisMasterSchema.customFields || [],
    });
    showToast('Copied field defaults from Student Management SIS Schema. Click Save to apply.');
  };

  const handleSaveFormDesign = (e: React.FormEvent) => {
    e.preventDefault();
    const appSig = signatories.applicationForm;
    const syncedDesignation =
      appSig.designationPreset === 'Custom'
        ? (appSig.customDesignation || '').trim() || formSignatoryTitle || 'Head of Institution'
        : appSig.designationPreset;
    const syncedName = (appSig.personName || '').trim() || formSignatoryName || 'Principal';

    setFormSignatoryName(syncedName);
    setFormSignatoryTitle(syncedDesignation);

    updateAdmissionFormConfig({
      heading: formHeading,
      instructions: formInstructions,
      signatoryName: syncedName,
      signatoryTitle: syncedDesignation,
      customFields,
      admissionSchemaConfig,
      postSubmitInstructions,
      signatories,
      admitCardTemplate,
    });
    showToast('Admission form fields, instructions, signatories, and Admit Card designer saved.');
  };

  const getDraftForClass = (cls: AcademicClass): AcademicClass => {
    const patch = intakeDrafts[cls.id] || {};
    return {
      ...cls,
      openForNewAdmission: patch.openForNewAdmission ?? cls.openForNewAdmission ?? true,
      openForReAdmission: patch.openForReAdmission ?? cls.openForReAdmission ?? true,
      newAdmissionFee:
        patch.newAdmissionFee ?? cls.newAdmissionFee ?? cls.admissionFee ?? 0,
      reAdmissionFee:
        patch.reAdmissionFee ?? cls.reAdmissionFee ?? cls.admissionFee ?? 0,
      admissionSeatLimit: patch.admissionSeatLimit ?? cls.admissionSeatLimit ?? 0,
      intakeYear: patch.intakeYear ?? cls.intakeYear ?? cls.activeCycle ?? String(activeAcademicYear),
      admissionFeeBreakdown:
        patch.admissionFeeBreakdown ?? cls.admissionFeeBreakdown ?? [],
      screeningMethod: patch.screeningMethod ?? cls.screeningMethod ?? 'direct',
      examDate: patch.examDate ?? cls.examDate ?? '',
      examTime: patch.examTime ?? cls.examTime ?? '',
      examVenue: patch.examVenue ?? cls.examVenue ?? '',
      totalMarks: patch.totalMarks ?? cls.totalMarks ?? 100,
      passMarks: patch.passMarks ?? cls.passMarks ?? 40,
    };
  };

  const updateClassDraft = (clsId: string, updater: (prev: Partial<AcademicClass>) => Partial<AcademicClass>) => {
    setIntakeDrafts((prev) => ({
      ...prev,
      [clsId]: updater(prev[clsId] || {}),
    }));
  };

  const handleSaveClassIntake = async (cls: AcademicClass) => {
    const merged = getDraftForClass(cls);
    setSavingIntakeId(cls.id);
    try {
      const res = await updateClassIntakeConfig(cls.id, {
        openForNewAdmission: merged.openForNewAdmission,
        openForReAdmission: merged.openForReAdmission,
        newAdmissionFee: Number(merged.newAdmissionFee || 0),
        reAdmissionFee: Number(merged.reAdmissionFee || 0),
        admissionSeatLimit: Number(merged.admissionSeatLimit || 0),
        intakeYear: merged.intakeYear,
        admissionFeeBreakdown: (merged.admissionFeeBreakdown || []).filter(
          (i) => i.label.trim() !== ''
        ),
        screeningMethod: merged.screeningMethod || 'direct',
        examDate: merged.examDate || '',
        examTime: merged.examTime || '',
        examVenue: merged.examVenue || '',
        totalMarks: Number(merged.totalMarks || 100),
        passMarks: Number(merged.passMarks || 40),
      });
      if (res.ok) {
        showToast(`Saved intake & screening rules for ${cls.name}.`);
      } else {
        showToast(res.error || `Failed to save ${cls.name} intake rules.`);
      }
    } finally {
      setSavingIntakeId(null);
    }
  };

  const handleIssueAdmitCardsBatch = async () => {
    setExamBusy('issue');
    try {
      const targetYear = examFilterYear === 'ALL' ? '' : examFilterYear;
      const res = await issueAdmissionAdmitCards({
        grade: examFilterGrade === 'ALL' ? undefined : examFilterGrade,
        intakeYear: targetYear || undefined,
        examDate: examDateInput || selectedExamClassObj?.examDate || 'Saturday, 12 December 2026',
        examTime: examTimeInput || selectedExamClassObj?.examTime || '10:00 AM – 12:00 PM',
        examVenue: examVenueInput || selectedExamClassObj?.examVenue || 'Main Campus Examination Center',
        examRoom: examRoomInput || 'Hall 101',
        startRoll: Number(startRollInput) || 1001,
      });
      if (res.ok) {
        const skippedNote =
          res.skippedUnpaidCount && res.skippedUnpaidCount > 0
            ? ` (${res.skippedUnpaidCount} unpaid candidate(s) skipped until fee is paid)`
            : '';
        showToast(
          `Admit cards synchronized: ${res.issuedCount ?? 0} newly issued test roll number(s).${skippedNote}`
        );
      } else {
        showToast(res.error || 'Failed to issue admit cards.');
      }
    } finally {
      setExamBusy(null);
    }
  };

  const handleSaveAllExamScores = async () => {
    const scoresToSave = examCandidates
      .map((app) => {
        const draft = scoreDrafts[app.id];
        if (!draft) return null;
        const written =
          draft.written !== undefined
            ? Number(draft.written)
            : app.writtenScore;
        const viva =
          draft.viva !== undefined
            ? Number(draft.viva)
            : app.vivaScore ?? 0;
        if (written === undefined && draft.viva === undefined) return null;
        const safeWritten = Number.isFinite(written) ? Number(written) : 0;
        const safeViva = Number.isFinite(viva) ? Number(viva) : 0;
        return {
          applicationId: app.id,
          writtenScore: safeWritten,
          vivaScore: safeViva,
          totalScore: safeWritten + safeViva,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (scoresToSave.length === 0) {
      showToast('Enter written/viva marks in the table before saving.');
      return;
    }

    setExamBusy('save');
    try {
      const res = await saveAdmissionExamScores({ scores: scoresToSave });
      if (res.ok) {
        setScoreDrafts({});
        showToast(`Saved written/viva scores for ${scoresToSave.length} candidate(s).`);
      } else {
        showToast(res.error || 'Failed to save exam scores.');
      }
    } finally {
      setExamBusy(null);
    }
  };

  const handlePublishMeritList = async () => {
    setExamBusy('publish');
    try {
      // Save any unsaved score drafts first so ranks reflect latest inputs
      const pendingScores = examCandidates
        .map((app) => {
          const draft = scoreDrafts[app.id];
          if (!draft) return null;
          const safeWritten = draft.written !== undefined ? Number(draft.written) || 0 : app.writtenScore ?? 0;
          const safeViva = draft.viva !== undefined ? Number(draft.viva) || 0 : app.vivaScore ?? 0;
          return {
            applicationId: app.id,
            writtenScore: safeWritten,
            vivaScore: safeViva,
            totalScore: safeWritten + safeViva,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (pendingScores.length > 0) {
        await saveAdmissionExamScores({ scores: pendingScores });
        setScoreDrafts({});
      }

      const targetYear = examFilterYear === 'ALL' ? undefined : examFilterYear;
      const res = await publishAdmissionMeritList({
        grade: examFilterGrade === 'ALL' ? undefined : examFilterGrade,
        intakeYear: targetYear,
        seatLimit: Number(meritSeatLimit) || selectedExamClassObj?.admissionSeatLimit || 50,
        waitingLimit: Number(meritWaitingLimit) || 20,
        passMarks: Number(meritPassMarks) || selectedExamClassObj?.passMarks || 40,
      });
      if (res.ok) {
        showToast(`Merit & Waiting List published live to Admissions Tracking Portal.`);
      } else {
        showToast(res.error || 'Failed to publish merit list.');
      }
    } finally {
      setExamBusy(null);
    }
  };

  return (
    <div className="flex flex-col w-full space-y-6">
      {/* Header & Navigation */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 no-print">
        <div>
          <span className="text-[11px] uppercase tracking-wider text-primary-container font-semibold">
            Admissions Desk &amp; Academic Year Promotion Enrollment
          </span>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
            Admission &amp; Re-Admission Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
            Detect promoted students awaiting Re-admission, manage New Admission applicants, configure per-class fees &amp; MFS billing sync, and print Dual-Copy A4 receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshFromServer()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/25 text-xs font-semibold cursor-pointer"
            title="Sync latest applicants and re-admissions from database"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync
          </button>

          <Link
            href="/admissions"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Public Portal
          </Link>

          <button
            type="button"
            onClick={() => setShowWalkInModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold shadow-xs cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            + New Walk-in Admission
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 no-print">
        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
            Pending Re-admission
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
            {pendingReAdmissionCount}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">
            Promoted cohort awaiting enrollment
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
            Re-admissions Submitted / Done
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-primary-container mt-1">
            {submittedReAdmissionCount} / {completedReAdmissionCount}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">
            {promotedCohortStudents.length} total promoted tracked
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
            Applicant Queue
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-on-surface mt-1">
            {admissions.length}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">
            {admissions.filter((a) => a.status !== 'Admitted').length} active candidates
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
            Counter Cash &amp; MFS Pending
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {pendingVerificationCount}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">
            {mfsCaps?.anyLiveGateway ? 'Live Gateway + Counter Ready' : 'Counter Cash & Manual TrxID Ready'}
          </div>
        </div>
      </div>

      {/* Intake Announcement & Window Status Strip */}
      <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-on-surface">
            {currentIntakeAnn?.status === 'Announced' && !cmsConfig.isAdmissionOpen ? (
              <CalendarClock className="w-4 h-4 text-amber-700 shrink-0" />
            ) : cmsConfig.isAdmissionOpen || currentIntakeAnn?.status === 'Open' ? (
              <Unlock className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-on-surface-variant shrink-0" />
            )}
            <span>
              {currentIntakeAnn
                ? currentIntakeAnn.title
                : 'Admission Intake Window Control'}
            </span>
          </div>
          <div className="text-[11px] text-on-surface-variant flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              className={`font-bold ${
                currentIntakeAnn?.status === 'Announced' && !cmsConfig.isAdmissionOpen
                  ? 'text-amber-800'
                  : cmsConfig.isAdmissionOpen || currentIntakeAnn?.status === 'Open'
                  ? 'text-emerald-800'
                  : 'text-on-surface-variant'
              }`}
            >
              {currentIntakeAnn?.status === 'Announced' && !cmsConfig.isAdmissionOpen
                ? 'Announced · Waiting for Promotion Engine'
                : cmsConfig.isAdmissionOpen || currentIntakeAnn?.status === 'Open'
                ? 'Window Open (Live)'
                : 'Window Closed / Paused'}
            </span>
            {currentIntakeAnn && (
              <>
                <span aria-hidden="true">&middot;</span>
                <span className="font-mono tabular-nums">
                  Intake {currentIntakeAnn.targetAcademicYear}
                </span>
                <span aria-hidden="true">&middot;</span>
                <span>
                  {currentIntakeAnn.openNewClasses.length > 0
                    ? `${currentIntakeAnn.openNewClasses.length} class(es): ${currentIntakeAnn.openNewClasses.join(', ')}`
                    : 'All classes'}
                </span>
                {currentIntakeAnn.triggeredByPromotionAt && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span>
                      Opened by Promotion ({currentIntakeAnn.triggeredByPromotionClass || 'Cohort'})
                    </span>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currentIntakeAnn && currentIntakeAnn.status !== 'Open' && (
            <button
              type="button"
              disabled={annBusy}
              onClick={async () => {
                setAnnBusy(true);
                const r = await setAdmissionIntakeStatus('Open');
                setAnnBusy(false);
                showToast(
                  r.ok
                    ? `Opened admission window for ${currentIntakeAnn.targetAcademicYear}.`
                    : r.error || 'Failed to open window.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Open Window Now
            </button>
          )}
          {currentIntakeAnn && currentIntakeAnn.status === 'Open' && (
            <button
              type="button"
              disabled={annBusy}
              onClick={async () => {
                setAnnBusy(true);
                const r = await setAdmissionIntakeStatus('Closed');
                setAnnBusy(false);
                showToast(
                  r.ok
                    ? 'Closed current admission window.'
                    : r.error || 'Failed to close window.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-on-surface text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Close Window
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('intake')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Megaphone className="w-3.5 h-3.5 text-primary-container" />
            {currentIntakeAnn ? 'Edit / Announce Intake' : 'Announce New Intake'}
          </button>
        </div>
      </div>

      {/* Sub-Tab Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-surface-container-low border border-outline-variant/25 no-print">
        <button
          type="button"
          onClick={() => setSubTab('re-admission')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            subTab === 're-admission'
              ? 'bg-primary-container text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          Promoted &amp; Re-admission ({promotedCohortStudents.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('queue')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'queue'
              ? 'bg-primary-container text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          New &amp; All Applications ({admissions.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('exam-merit')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'exam-merit'
              ? 'bg-primary-container text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Award className="w-4 h-4" />
          Written Exam &amp; Merit List
        </button>

        <button
          type="button"
          onClick={() => setSubTab('intake')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'intake'
              ? 'bg-primary-container text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Class Intake &amp; Fee Rules
        </button>

        <button
          type="button"
          onClick={() => setSubTab('form-design')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'form-design'
              ? 'bg-primary-container text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Settings2 className="w-4 h-4" />
          Fields, Signatories &amp; Admit Design
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* SUB-TAB 1: PROMOTED & RE-ADMISSION COHORT */}
      {subTab === 're-admission' && (
        <div className="space-y-4 no-print">
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-on-surface-variant" />
                <input
                  type="text"
                  placeholder="Search by Name, System ID, Old Roll, Class..."
                  value={reAdmissionSearch}
                  onChange={(e) => setReAdmissionSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                />
              </div>
              <select
                value={reAdmissionYearFilter}
                onChange={(e) => setReAdmissionYearFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
              >
                <option value="ALL">All Academic Years</option>
                {sessionList.map((s) => (
                  <option key={s.year} value={s.year}>
                    Session {s.year} {s.isCurrent ? '(Active)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                ['all', 'Pending Re-admission', 'Submitted', 'Completed'] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setReAdmissionFilter(st)}
                  className={`px-3 py-2 rounded-xl font-semibold border cursor-pointer ${
                    reAdmissionFilter === st
                      ? 'bg-secondary text-on-secondary border-secondary'
                      : 'bg-surface-container-low border-outline-variant/30 text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {st === 'all' ? 'All Promoted' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
            {filteredPromotedCohort.length === 0 ? (
              <div className="p-10 text-center space-y-2 text-xs text-on-surface-variant">
                <UserCheck className="w-8 h-8 mx-auto text-on-surface-variant/60" />
                <div className="text-sm font-bold text-on-surface">
                  No Promoted Re-Admission Students Found
                </div>
                <p className="max-w-md mx-auto">
                  Use <strong>Student Management &rarr; Promote Selected</strong> with{' '}
                  <strong>Pending Re-admission</strong> mode to queue promoted students from an academic year (e.g. 2026 &rarr; 2027) for Re-admission here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/25">
                      <th className="py-3 px-4 font-semibold">Student</th>
                      <th className="py-3 px-4 font-semibold">Previous Year &amp; Roll</th>
                      <th className="py-3 px-4 font-semibold">Promoted Target Class</th>
                      <th className="py-3 px-4 font-semibold">Re-admission Fee &amp; Payment</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/15 text-on-surface">
                    {filteredPromotedCohort.map((stu) => {
                      const rs = stu.reAdmissionState!;
                      const { app, inv } = findAppAndInvoiceForStudent(stu);
                      const feeAmt =
                        inv?.totalPayable ??
                        app?.paymentSummary?.feeAmount ??
                        academicClasses.find((c) => c.name === rs.targetClassName)?.reAdmissionFee ??
                        0;
                      const payStatus =
                        inv?.status || app?.paymentSummary?.paymentStatus || (feeAmt > 0 ? 'Unpaid' : 'Waived');

                      return (
                        <tr key={stu.id} className="hover:bg-surface-container-low/40">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-sm text-on-surface">{stu.fullName}</div>
                            <div className="text-[11px] font-mono text-on-surface-variant">
                              {stu.systemId} &bull; {stu.phone || 'No Phone'}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 font-mono tabular-nums">
                            <div className="font-semibold text-on-surface">
                              {rs.sourceClassName} &bull; Roll #{rs.sourceRollNumber}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              Year {rs.sourceAcademicYear} ({rs.sourceSectionName === 'Common' ? 'Combined' : `Sec ${rs.sourceSectionName}`})
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-bold text-primary-container inline-flex items-center gap-1">
                              <span>{rs.targetClassName}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                              <span className="font-mono tabular-nums">
                                Roll #{rs.targetRollNumber}
                              </span>
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              Year <strong className="font-mono">{rs.targetAcademicYear}</strong> &bull;{' '}
                              {formatGroupSectionDisplay(rs.targetGroup, rs.targetSectionName)}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-mono font-bold tabular-nums">
                              {feeAmt > 0 ? `৳${feeAmt.toLocaleString()}` : 'Free / ৳0'}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              {app?.paymentSummary?.paymentChannel || inv?.paymentMethod || payStatus}
                              {app?.paymentSummary?.trxId ? ` · ${app.paymentSummary.trxId}` : ''}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                rs.status === 'Completed'
                                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                  : rs.status === 'Submitted'
                                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                                  : 'bg-sky-50 text-sky-900 border-sky-200'
                              }`}
                            >
                              {rs.status}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {rs.status !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() => setReAdmissionStudent(stu)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold shadow-xs cursor-pointer"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Re-admission
                                </button>
                              )}

                              {app && payStatus !== 'Paid' && payStatus !== 'Not Required' && feeAmt > 0 && (
                                <button
                                  type="button"
                                  disabled={verifyingAppId === app.id}
                                  onClick={() => void handleVerifyMfsAndFinalize(app)}
                                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                                >
                                  {app.paymentSummary?.paymentChannel === 'Cash' ? (
                                    <Banknote className="w-3.5 h-3.5" />
                                  ) : (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  )}
                                  {verifyingAppId === app.id
                                    ? 'Processing...'
                                    : app.paymentSummary?.paymentChannel === 'Cash'
                                    ? 'Receive Cash & Finalize'
                                    : 'Verify MFS & Finalize'}
                                </button>
                              )}

                              {app && (
                                <button
                                  type="button"
                                  onClick={() => setSlipModal({ application: app, invoice: inv })}
                                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold cursor-pointer"
                                  title="Print A4 Re-admission Slip"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  Slip
                                </button>
                              )}

                              {(inv || (app && feeAmt > 0)) && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptModal({ application: app, invoice: inv })}
                                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold cursor-pointer"
                                  title="Print Dual-Copy A4 Money Receipt"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                  Receipt
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: NEW & ALL ADMISSIONS QUEUE */}
      {subTab === 'queue' && (
        <div className="space-y-4 no-print">
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadApplicantTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold border border-outline-variant/30 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV Template
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary text-on-secondary text-xs font-bold cursor-pointer hover:opacity-90">
                <Upload className="w-3.5 h-3.5" />
                Import Applicants (CSV)
                <input type="file" accept=".csv" onChange={handleImportApplicantsCsv} className="hidden" />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-on-surface-variant" />
                <input
                  type="text"
                  placeholder="Search name, code, TrxID..."
                  value={queueSearch}
                  onChange={(e) => {
                    setQueueSearch(e.target.value);
                    setQueuePage(1);
                  }}
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs w-48"
                />
              </div>

              <select
                value={queueYearFilter}
                onChange={(e) => {
                  setQueueYearFilter(e.target.value);
                  setQueuePage(1);
                }}
                className="px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
              >
                <option value="ALL">All Intake Years</option>
                {sessionList.map((s) => (
                  <option key={s.year} value={s.year}>
                    Intake {s.year} {s.isCurrent ? '(Active)' : ''}
                  </option>
                ))}
              </select>

              <select
                value={admissionFilter}
                onChange={(e) => {
                  setAdmissionFilter(
                    e.target.value as 'all' | 'Approved' | 'Under Review' | 'Pending' | 'Admitted'
                  );
                  setQueuePage(1);
                }}
                className="px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
              >
                <option value="all">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Under Review">Under Review</option>
                <option value="Approved">Approved</option>
                <option value="Admitted">Admitted</option>
              </select>
            </div>
          </div>

          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/25">
                    <th className="py-3 px-4 font-semibold">Applicant</th>
                    <th className="py-3 px-4 font-semibold">Class, Group &amp; Year</th>
                    <th className="py-3 px-4 font-semibold">Guardian &amp; Phone</th>
                    <th className="py-3 px-4 font-semibold">Fee &amp; MFS Payment</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15 text-on-surface">
                  {displayedQueueAdmissions.map((app) => {
                    const matchedInv = findInvoiceForApp(app);
                    const feeAmt =
                      matchedInv?.totalPayable ?? app.paymentSummary?.feeAmount ?? 0;
                    const payStatus =
                      matchedInv?.status === 'Paid'
                        ? 'Paid'
                        : app.paymentSummary?.paymentStatus || (feeAmt > 0 ? 'Pending Verification' : 'Not Required');
                    const isMfsPending = payStatus === 'Pending Verification';

                    return (
                      <tr key={app.id} className="hover:bg-surface-container-low/40">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-sm flex flex-wrap items-center gap-1.5">
                            <span>{app.applicantName}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                app.applicationType === 're-admission'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-sky-100 text-sky-900'
                              }`}
                            >
                              {app.applicationType === 're-admission' ? 'Re-admission' : 'New'}
                            </span>
                          </div>
                          <div className="text-[11px] text-on-surface-variant font-mono tabular-nums">
                            {app.applicationCode} &bull; {app.appliedTime}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold">
                            {app.grade}{' '}
                            {app.targetAcademicYear ? (
                              <span className="font-mono text-on-surface-variant">
                                ({app.targetAcademicYear})
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {app.group || 'General'} &bull; {app.religionGroup || 'Islam'}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-on-surface-variant">
                          <div>{app.fatherName || '—'}</div>
                          <div className="font-mono tabular-nums text-[11px]">{app.phone || '—'}</div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-mono font-bold tabular-nums">
                            {feeAmt > 0 ? `৳${feeAmt.toLocaleString()}` : 'Free'}
                          </div>
                          <div className="text-[11px]">
                            <span
                              className={`font-semibold ${
                                payStatus === 'Paid'
                                  ? 'text-emerald-800'
                                  : isMfsPending
                                  ? 'text-amber-800'
                                  : 'text-on-surface-variant'
                              }`}
                            >
                              {app.paymentSummary?.paymentChannel || 'Counter'} ({payStatus})
                            </span>
                            {app.paymentSummary?.trxId ? (
                              <span className="block font-mono text-[10px] text-on-surface-variant">
                                TrxID: {app.paymentSummary.trxId}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 font-semibold">
                          <div className="space-y-0.5">
                            {app.status === 'Admitted' ? (
                              <span className="text-emerald-800 block">
                                Admitted ({app.assignedClass} {app.assignedSection} &bull; Roll #{app.assignedRoll})
                              </span>
                            ) : app.status === 'Approved' ? (
                              <span className="text-emerald-700 block">Approved</span>
                            ) : app.status === 'Under Review' ? (
                              <span className="text-amber-800 block">Under Review</span>
                            ) : (
                              <span className="text-on-surface-variant block">Pending</span>
                            )}
                            {app.testRollNumber && (
                              <span className="inline-block font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                Test Roll: {app.testRollNumber}
                              </span>
                            )}
                            {app.meritPublished && app.selectionStatus === 'selected' && (
                              <span className="inline-block ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold">
                                Merit #{app.meritRank}
                              </span>
                            )}
                            {app.meritPublished && app.selectionStatus === 'waiting' && (
                              <span className="inline-block ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                                Waiting #{app.waitingRank}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {(app.admitCardIssued || app.testRollNumber || app.applicationType !== 're-admission') && (
                              <button
                                type="button"
                                onClick={() => setAdmitCardApp(app)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 hover:bg-indigo-100 font-semibold cursor-pointer inline-flex items-center gap-1"
                                title="View / Print Admission Test Admit Card"
                              >
                                <Award className="w-3.5 h-3.5" />
                                Admit Card
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setSlipModal({ application: app, invoice: matchedInv })}
                              className="px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-semibold cursor-pointer inline-flex items-center gap-1"
                              title="Print Application Slip"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Slip
                            </button>

                            {(matchedInv || feeAmt > 0) && (
                              <button
                                type="button"
                                onClick={() => setReceiptModal({ application: app, invoice: matchedInv })}
                                className="px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-semibold cursor-pointer inline-flex items-center gap-1"
                                title="Print Dual-Copy Payment Receipt"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                Receipt
                              </button>
                            )}

                            {(payStatus !== 'Paid' && payStatus !== 'Not Required' && feeAmt > 0) && (
                              <button
                                type="button"
                                disabled={verifyingAppId === app.id}
                                onClick={() => void handleVerifyMfsAndFinalize(app)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                {app.paymentSummary?.paymentChannel === 'Cash' || !app.paymentSummary?.paymentChannel ? (
                                  <Banknote className="w-3.5 h-3.5" />
                                ) : (
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                )}
                                {verifyingAppId === app.id
                                  ? 'Processing...'
                                  : app.paymentSummary?.paymentChannel === 'Cash' || !app.paymentSummary?.paymentChannel
                                  ? 'Receive Cash'
                                  : 'Verify MFS'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setEditingApp({ ...app })}
                              className="px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-semibold cursor-pointer"
                            >
                              Edit
                            </button>

                            {app.status !== 'Admitted' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => updateAdmissionStatus(app.id, 'Approved')}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const resolvedClsObj =
                                      academicClasses.find((c) => c.name === app.grade) ||
                                      academicClasses[0];
                                    const nextCls = resolvedClsObj?.name || 'Class 6';
                                    const clsGroups = resolvedClsObj?.groups || ['General'];
                                    const nextGrp =
                                      app.group && clsGroups.includes(app.group)
                                        ? app.group
                                        : clsGroups[0] || 'General';
                                    const nextSec =
                                      getEffectiveSectionsForClassGroup(resolvedClsObj, nextGrp)[0] ||
                                      'Common';
                                    setAdmittingApp(app);
                                    setTargetStudentId('');
                                    setTargetClass(nextCls);
                                    setTargetSection(nextSec);
                                    setTargetGroup(nextGrp);
                                    setTargetRoll(getNextRollForClassSection(nextCls, nextSec));
                                    setAdmitError(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-primary-container text-on-primary hover:bg-primary font-semibold cursor-pointer"
                                >
                                  Admit to Class
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => deleteAdmissionApplication(app.id)}
                              className="p-1.5 rounded-lg text-error hover:bg-error-container/20 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {(totalQueueCount > QUEUE_PER_PAGE || queueLoading) && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-outline-variant/20 bg-surface-container-low/50 text-xs text-on-surface-variant">
                <span>
                  {queueLoading
                    ? 'Loading applications from server...'
                    : `Showing ${totalQueueCount === 0 ? 0 : (safeQueuePage - 1) * QUEUE_PER_PAGE + 1}–${Math.min(
                        safeQueuePage * QUEUE_PER_PAGE,
                        totalQueueCount
                      )} of ${totalQueueCount} applications`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeQueuePage <= 1 || queueLoading}
                    onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-outline-variant/40 bg-white text-on-surface font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-mono font-semibold text-on-surface">
                    {safeQueuePage} / {totalQueuePages}
                  </span>
                  <button
                    type="button"
                    disabled={safeQueuePage >= totalQueuePages || queueLoading}
                    onClick={() => setQueuePage((p) => Math.min(totalQueuePages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-outline-variant/40 bg-white text-on-surface font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2B: WRITTEN EXAM, ADMIT CARDS & MERIT LIST */}
      {subTab === 'exam-merit' && (
        <div className="space-y-5 no-print">
          {/* Control Panel: Filter, Schedule & Batch Actions */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-outline-variant/20 pb-3">
              <div>
                <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
                  <Award className="w-5 h-5 text-primary-container" />
                  Admission Test, Admit Cards &amp; Merit Publication
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Issue unique Test Roll Numbers &amp; printable Admit Cards, record written/viva marks, and publish ranked Merit &amp; Waiting lists to unlock final student admission.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={examFilterYear}
                  onChange={(e) => setExamFilterYear(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  <option value="ALL">All Sessions / Years</option>
                  {sessionList.map((s) => (
                    <option key={s.year} value={s.year}>
                      {s.year} {s.isCurrent ? '(Active)' : ''}
                    </option>
                  ))}
                </select>
                <select
                  value={examFilterGrade}
                  onChange={(e) => {
                    const nextGrade = e.target.value;
                    setExamFilterGrade(nextGrade);
                    const cls = academicClasses.find((c) => c.name === nextGrade);
                    if (cls) {
                      if (cls.examDate) setExamDateInput(cls.examDate);
                      if (cls.examTime) setExamTimeInput(cls.examTime);
                      if (cls.examVenue) setExamVenueInput(cls.examVenue);
                      if (cls.admissionSeatLimit) setMeritSeatLimit(cls.admissionSeatLimit);
                      if (cls.passMarks !== undefined) setMeritPassMarks(cls.passMarks);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  {Array.from(new Set(academicClasses.map((c) => c.name))).map((clsName) => (
                    <option key={clsName} value={clsName}>
                      {clsName}
                    </option>
                  ))}
                  <option value="ALL">All Classes</option>
                </select>
              </div>
            </div>

            {/* Schedule & Cutoff Settings Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Exam Date</label>
                <input
                  type="text"
                  placeholder={selectedExamClassObj?.examDate || 'e.g. 12 Dec 2026'}
                  value={examDateInput}
                  onChange={(e) => setExamDateInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Exam Time</label>
                <input
                  type="text"
                  placeholder={selectedExamClassObj?.examTime || '10:00 AM - 12:00 PM'}
                  value={examTimeInput}
                  onChange={(e) => setExamTimeInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Exam Venue</label>
                <input
                  type="text"
                  placeholder={selectedExamClassObj?.examVenue || 'Main Campus'}
                  value={examVenueInput}
                  onChange={(e) => setExamVenueInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Room / Hall</label>
                <input
                  type="text"
                  value={examRoomInput}
                  onChange={(e) => setExamRoomInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Start Roll</label>
                <input
                  type="number"
                  min={1}
                  value={startRollInput}
                  onChange={(e) => setStartRollInput(Number(e.target.value) || 1001)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Seat / Merit Cap</label>
                <input
                  type="number"
                  min={1}
                  value={meritSeatLimit}
                  onChange={(e) => setMeritSeatLimit(Math.max(1, Number(e.target.value) || 50))}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Pass / Wait Cap</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={0}
                    title="Pass Marks"
                    value={meritPassMarks}
                    onChange={(e) => setMeritPassMarks(Math.max(0, Number(e.target.value) || 0))}
                    className="w-1/2 px-2 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    title="Waiting List Cap"
                    value={meritWaitingLimit}
                    onChange={(e) => setMeritWaitingLimit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-1/2 px-2 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/20">
              <div className="text-xs text-on-surface-variant">
                Showing <strong className="text-on-surface">{examCandidates.length}</strong> new-admission candidate(s) &bull;{' '}
                <strong>{examCandidates.filter((c) => c.admitCardIssued || c.testRollNumber).length}</strong> Admit Cards issued &bull;{' '}
                <strong className="text-emerald-800">{examCandidates.filter((c) => c.selectionStatus === 'selected').length}</strong> Selected
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={examBusy !== null || examCandidates.length === 0}
                  onClick={() => {
                    const eligible = examCandidates.filter((c) => {
                      const feeAmt = c.paymentSummary?.feeAmount ?? 0;
                      const cleared =
                        feeAmt <= 0 ||
                        c.paymentSummary?.paymentStatus === 'Paid' ||
                        c.paymentSummary?.paymentStatus === 'Not Required' ||
                        c.paymentSummary?.paymentChannel === 'Waived';
                      return cleared && (c.admitCardIssued || Boolean(c.testRollNumber));
                    });
                    if (eligible.length === 0) {
                      showToast(
                        'No fee-paid candidates with issued Admit Cards in this filter yet. Click "Issue Admit Cards" after fee payment.'
                      );
                      return;
                    }
                    setBulkAdmitApps(eligible);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-on-surface text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <LayoutTemplate className="w-3.5 h-3.5 text-indigo-700" />
                  Bulk Print Admit Cards
                </button>

                <button
                  type="button"
                  disabled={examBusy !== null || examCandidates.length === 0}
                  onClick={() => void handleIssueAdmitCardsBatch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {examBusy === 'issue' ? 'Issuing Rolls...' : 'Issue Admit Cards / Test Rolls'}
                </button>

                <button
                  type="button"
                  disabled={examBusy !== null || Object.keys(scoreDrafts).length === 0}
                  onClick={() => void handleSaveAllExamScores()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-secondary hover:bg-secondary/90 disabled:opacity-50 text-on-secondary text-xs font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {examBusy === 'save' ? 'Saving Marks...' : 'Save Scores'}
                </button>

                <button
                  type="button"
                  disabled={examBusy !== null || examCandidates.length === 0}
                  onClick={() => void handlePublishMeritList()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {examBusy === 'publish' ? 'Publishing...' : 'Compute & Publish Merit List'}
                </button>
              </div>
            </div>
          </div>

          {/* Exam & Merit Scoring Table */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/25">
                    <th className="py-3 px-4 font-semibold">Test Roll / Room</th>
                    <th className="py-3 px-4 font-semibold">Candidate</th>
                    <th className="py-3 px-4 font-semibold">Written Marks</th>
                    <th className="py-3 px-4 font-semibold">Viva / Oral</th>
                    <th className="py-3 px-4 font-semibold">Total</th>
                    <th className="py-3 px-4 font-semibold">Selection / Merit</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15 text-on-surface">
                  {examCandidates.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-on-surface-variant">
                        No new-admission applications matched this class and academic session filter.
                      </td>
                    </tr>
                  )}
                  {examCandidates.map((app) => {
                    const draft = scoreDrafts[app.id] || {};
                    const writtenVal =
                      draft.written !== undefined
                        ? draft.written
                        : app.writtenScore !== undefined
                        ? String(app.writtenScore)
                        : '';
                    const vivaVal =
                      draft.viva !== undefined
                        ? draft.viva
                        : app.vivaScore !== undefined
                        ? String(app.vivaScore)
                        : '0';
                    const liveTotal =
                      writtenVal !== '' || vivaVal !== '0'
                        ? (Number(writtenVal) || 0) + (Number(vivaVal) || 0)
                        : app.totalScore;

                    return (
                      <tr key={app.id} className="hover:bg-surface-container-low/40">
                        <td className="py-3 px-4">
                          {app.testRollNumber ? (
                            <div>
                              <span className="font-mono font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                                {app.testRollNumber}
                              </span>
                              <div className="text-[10px] text-on-surface-variant mt-0.5">
                                {app.examRoom || 'Hall 101'} &bull; Seat {app.seatNumber || '—'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-on-surface-variant italic">Not Issued</span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-bold text-sm">{app.applicantName}</div>
                          <div className="text-[11px] text-on-surface-variant font-mono">
                            {app.applicationCode} &bull; {app.grade} ({app.targetAcademicYear || activeAcademicYear})
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            placeholder="0"
                            value={writtenVal}
                            onChange={(e) =>
                              setScoreDrafts((prev) => ({
                                ...prev,
                                [app.id]: { ...prev[app.id], written: e.target.value },
                              }))
                            }
                            className="w-20 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                          />
                        </td>

                        <td className="py-3 px-4">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            placeholder="0"
                            value={vivaVal}
                            onChange={(e) =>
                              setScoreDrafts((prev) => ({
                                ...prev,
                                [app.id]: { ...prev[app.id], viva: e.target.value },
                              }))
                            }
                            className="w-20 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                          />
                        </td>

                        <td className="py-3 px-4 font-mono font-bold text-sm tabular-nums text-primary-container">
                          {liveTotal !== undefined ? liveTotal : '—'}
                        </td>

                        <td className="py-3 px-4">
                          {app.status === 'Admitted' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-950 font-bold text-[11px]">
                              Admitted (Roll #{app.assignedRoll})
                            </span>
                          ) : app.selectionStatus === 'selected' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                              SELECTED &bull; Merit #{app.meritRank}
                            </span>
                          ) : app.selectionStatus === 'waiting' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-bold text-[11px]">
                              WAITING #{app.waitingRank}
                            </span>
                          ) : app.selectionStatus === 'rejected' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-900 font-bold text-[11px]">
                              Not Selected
                            </span>
                          ) : app.admitCardIssued ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 font-semibold text-[11px]">
                              Admit Card Ready
                            </span>
                          ) : (
                            <span className="text-on-surface-variant text-[11px]">Applied</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAdmitCardApp(app)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 hover:bg-indigo-100 font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Admit Card
                            </button>

                            {app.status !== 'Admitted' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const resolvedClsObj =
                                    academicClasses.find(
                                      (c) =>
                                        c.name === app.grade &&
                                        (!app.targetAcademicYear || c.activeCycle === app.targetAcademicYear)
                                    ) ||
                                    academicClasses.find((c) => c.name === app.grade) ||
                                    academicClasses[0];
                                  const nextCls = resolvedClsObj?.name || 'Class 6';
                                  const clsGroups = resolvedClsObj?.groups || ['General'];
                                  const nextGrp =
                                    app.group && clsGroups.includes(app.group)
                                      ? app.group
                                      : clsGroups[0] || 'General';
                                  const nextSec =
                                    getEffectiveSectionsForClassGroup(resolvedClsObj, nextGrp)[0] ||
                                    'Common';
                                  setAdmittingApp(app);
                                  setTargetStudentId('');
                                  setTargetClass(nextCls);
                                  setTargetSection(nextSec);
                                  setTargetGroup(nextGrp);
                                  setTargetRoll(getNextRollForClassSection(nextCls, nextSec));
                                  setAdmitError(null);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-primary-container text-on-primary hover:bg-primary font-semibold cursor-pointer"
                              >
                                Admit to Class
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CLASS INTAKE, FEES & MFS GATEWAY READINESS */}
      {subTab === 'intake' && (
        <div className="space-y-5 no-print">
          {/* Announce New Intake & Promotion Window Trigger Panel */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-outline-variant/20 pb-3.5">
              <div>
                <div className="flex items-center gap-2 font-bold text-sm text-on-surface">
                  <Megaphone className="w-4 h-4 text-primary-container" />
                  New Intake Announcement &amp; Promotion Engine Trigger
                </div>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Announce an upcoming session intake now. When <strong>Wait for Promotion Engine</strong> is enabled, public New Admission stays queued as Announced and opens automatically the moment you trigger Promotion for that year.
                </p>
              </div>
              {currentIntakeAnn && (
                <div className="text-[11px] font-semibold text-on-surface-variant shrink-0">
                  Current Status:{' '}
                  <span
                    className={
                      currentIntakeAnn.status === 'Open'
                        ? 'text-emerald-800 font-bold'
                        : currentIntakeAnn.status === 'Announced'
                        ? 'text-amber-800 font-bold'
                        : 'text-on-surface font-bold'
                    }
                  >
                    {currentIntakeAnn.status === 'Announced'
                      ? 'Announced (Waiting for Promotion)'
                      : currentIntakeAnn.status}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Target Intake Year / Session *
                </label>
                <select
                  value={annTargetYear}
                  onChange={(e) => setAnnTargetYear(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                >
                  {!sessionList.some((s) => s.year === annTargetYear) && annTargetYear && (
                    <option value={annTargetYear}>{annTargetYear}</option>
                  )}
                  {!sessionList.some((s) => s.year === defaultNextIntakeYear) &&
                    defaultNextIntakeYear !== annTargetYear && (
                      <option value={defaultNextIntakeYear}>{defaultNextIntakeYear} (Upcoming)</option>
                    )}
                  {sessionList.map((s) => (
                    <option key={s.year} value={s.year}>
                      {s.year} ({s.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Intake Circular Title *
                </label>
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Academic Session 2027 — Admission & Re-Admission Circular"
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Application Deadline (Optional)
                </label>
                <input
                  type="text"
                  value={annDeadline}
                  onChange={(e) => setAnnDeadline(e.target.value)}
                  placeholder="e.g. 25 December 2026"
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Circular Notice &amp; Instructions
                </label>
                <textarea
                  rows={2}
                  value={annNoticeText}
                  onChange={(e) => setAnnNoticeText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                />
              </div>
            </div>

            {/* Eligible Classes for New Admission */}
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-on-surface">
                  Classes Open for New Admission in This Intake ({annOpenClasses.length} selected)
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setAnnOpenClasses(uniqueClassNames)}
                    className="font-semibold text-primary-container hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span aria-hidden="true">&middot;</span>
                  <button
                    type="button"
                    onClick={() => setAnnOpenClasses([])}
                    className="font-semibold text-on-surface-variant hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {uniqueClassNames.map((clsName) => {
                  const active = annOpenClasses.includes(clsName);
                  return (
                    <button
                      key={clsName}
                      type="button"
                      onClick={() =>
                        setAnnOpenClasses((prev) =>
                          prev.includes(clsName)
                            ? prev.filter((x) => x !== clsName)
                            : [...prev, clsName]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-primary-container text-on-primary border-primary-container'
                          : 'bg-surface-container-low text-on-surface-variant border-outline-variant/30 hover:text-on-surface'
                      }`}
                    >
                      {clsName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Workflow Trigger Options & Submit */}
            <div className="pt-3 border-t border-outline-variant/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annAutoOpen}
                    onChange={(e) => setAnnAutoOpen(e.target.checked)}
                    className="w-4 h-4 accent-primary-container"
                  />
                  <span className="font-semibold text-on-surface">
                    Auto-open Public Admission Window when Promotion Engine promotes students to{' '}
                    <span className="font-mono">{annTargetYear || defaultNextIntakeYear}</span>
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annOpenReAdm}
                    onChange={(e) => setAnnOpenReAdm(e.target.checked)}
                    className="w-4 h-4 accent-primary-container"
                  />
                  <span className="text-on-surface-variant">
                    Automatically enable Re-admission on promoted classes when Promotion runs
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annPublishNotice}
                    onChange={(e) => setAnnPublishNotice(e.target.checked)}
                    className="w-4 h-4 accent-primary-container"
                  />
                  <span className="text-on-surface-variant">
                    Publish official intake notice on Website Notice Board
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {currentIntakeAnn && currentIntakeAnn.status !== 'Announced' && (
                  <button
                    type="button"
                    disabled={annBusy}
                    onClick={async () => {
                      setAnnBusy(true);
                      const r = await setAdmissionIntakeStatus('Announced');
                      setAnnBusy(false);
                      showToast(
                        r.ok
                          ? 'Set intake back to Announced (waiting for Promotion Engine).'
                          : r.error || 'Failed to update status.'
                      );
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Hold for Promotion
                  </button>
                )}

                <button
                  type="button"
                  disabled={annBusy || !annTargetYear.trim()}
                  onClick={async () => {
                    setAnnBusy(true);
                    const r = await announceAdmissionIntake({
                      targetAcademicYear: annTargetYear.trim(),
                      title: annTitle.trim(),
                      noticeText: annNoticeText.trim(),
                      applicationDeadline: annDeadline.trim(),
                      openNewClasses: annOpenClasses,
                      openReAdmissionOnPromotion: annOpenReAdm,
                      autoOpenOnPromotion: annAutoOpen,
                      openImmediately: false,
                      publishNotice: annPublishNotice,
                    });
                    setAnnBusy(false);
                    showToast(
                      r.ok
                        ? `Announced ${annTargetYear} intake! Admission window will open automatically when Promotion runs.`
                        : r.error || 'Failed to announce intake.'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary font-bold cursor-pointer whitespace-nowrap"
                >
                  <Megaphone className="w-4 h-4" />
                  Announce Intake (Wait for Promotion)
                </button>

                <button
                  type="button"
                  disabled={annBusy || !annTargetYear.trim()}
                  onClick={async () => {
                    setAnnBusy(true);
                    const r = await announceAdmissionIntake({
                      targetAcademicYear: annTargetYear.trim(),
                      title: annTitle.trim(),
                      noticeText: annNoticeText.trim(),
                      applicationDeadline: annDeadline.trim(),
                      openNewClasses: annOpenClasses,
                      openReAdmissionOnPromotion: annOpenReAdm,
                      autoOpenOnPromotion: annAutoOpen,
                      openImmediately: true,
                      publishNotice: annPublishNotice,
                    });
                    setAnnBusy(false);
                    showToast(
                      r.ok
                        ? `Announced & opened ${annTargetYear} admission window immediately.`
                        : r.error || 'Failed to open intake.'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer whitespace-nowrap"
                >
                  <Unlock className="w-4 h-4" />
                  Announce &amp; Open Now
                </button>
              </div>
            </div>
          </div>

          {/* MFS & Auto-Billing Readiness Strip */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-sm text-on-surface">
                <CreditCard className="w-4 h-4 text-primary-container" />
                MFS Payment Synchronization &amp; Automatic Billing Ledger
              </div>
              <p className="text-xs text-on-surface-variant max-w-3xl">
                Amounts set per class below are automatically shown on the public Admission &amp; Re-admission Portal, synced into the Student Billing Ledger, dispatched as SMS receipts when configured, and printed as a half-and-half Dual-Copy A4 Payment Receipt.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold shrink-0">
              <span
                className={`px-2.5 py-1.5 rounded-lg border ${
                  mfsConfig.bkash.enabled
                    ? 'bg-pink-50 text-pink-900 border-pink-200'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/30'
                }`}
              >
                bKash {mfsCaps?.bkashLive ? 'API Live' : mfsConfig.bkash.enabled ? `Wallet ${mfsConfig.bkash.merchantNumber || 'Ready'}` : 'Off'}
              </span>
              <span
                className={`px-2.5 py-1.5 rounded-lg border ${
                  mfsConfig.nagad.enabled
                    ? 'bg-orange-50 text-orange-900 border-orange-200'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/30'
                }`}
              >
                Nagad {mfsCaps?.nagadLive ? 'API Live' : mfsConfig.nagad.enabled ? `Wallet ${mfsConfig.nagad.merchantNumber || 'Ready'}` : 'Off'}
              </span>
              <span
                className={`px-2.5 py-1.5 rounded-lg border ${
                  mfsConfig.rocket.enabled
                    ? 'bg-purple-50 text-purple-900 border-purple-200'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/30'
                }`}
              >
                Rocket {mfsCaps?.rocketLive ? 'API Live' : mfsConfig.rocket.enabled ? `Wallet ${mfsConfig.rocket.merchantNumber || 'Ready'}` : 'Off'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {academicClasses.map((cls) => {
              const draft = getDraftForClass(cls);
              const breakdown = draft.admissionFeeBreakdown || [];

              return (
                <div
                  key={cls.id}
                  className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-4 text-xs"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-outline-variant/20 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-on-surface">{cls.name}</h3>
                      <p className="text-[11px] text-on-surface-variant">
                        Active Cohort: {cls.activeCycle || activeAcademicYear} &bull;{' '}
                        {cls.groups?.join(', ') || 'General'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingIntakeId === cls.id}
                      onClick={() => void handleSaveClassIntake(cls)}
                      className="px-4 py-2 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary font-bold cursor-pointer"
                    >
                      {savingIntakeId === cls.id ? 'Saving...' : 'Save Class Rules'}
                    </button>
                  </div>

                  {/* Open Toggles */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/20 cursor-pointer">
                      <span className="font-semibold text-on-surface">New Admission Open</span>
                      <input
                        type="checkbox"
                        checked={draft.openForNewAdmission !== false}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            openForNewAdmission: e.target.checked,
                          }))
                        }
                        className="w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/20 cursor-pointer">
                      <span className="font-semibold text-on-surface">Re-admission Open</span>
                      <input
                        type="checkbox"
                        checked={draft.openForReAdmission !== false}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            openForReAdmission: e.target.checked,
                          }))
                        }
                        className="w-4 h-4"
                      />
                    </label>
                  </div>

                  {/* Fee & Seat Inputs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        New Adm. Fee (৳)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.newAdmissionFee ?? 0}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            newAdmissionFee: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Re-adm. Fee (৳)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.reAdmissionFee ?? 0}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            reAdmissionFee: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Intake Session / Year
                      </label>
                      <select
                        value={draft.intakeYear || activeAcademicYear}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            intakeYear: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                      >
                        {draft.intakeYear &&
                          !sessionList.some((s) => s.year === draft.intakeYear) && (
                            <option value={draft.intakeYear}>{draft.intakeYear}</option>
                          )}
                        {sessionList.map((s) => (
                          <option key={s.year} value={s.year}>
                            {s.year} ({s.status})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Seat Limit
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.admissionSeatLimit ?? 0}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            admissionSeatLimit: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Screening Method & Written Admission Exam Settings */}
                  <div className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-bold text-[11px] uppercase tracking-wider text-on-surface-variant">
                        Admission Screening Workflow
                      </span>
                      <select
                        value={draft.screeningMethod || 'direct'}
                        onChange={(e) =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            screeningMethod: e.target.value as 'direct' | 'written_exam' | 'lottery',
                          }))
                        }
                        className="px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs font-bold text-on-surface"
                      >
                        <option value="direct">Direct Admission</option>
                        <option value="written_exam">Written Exam + Admit Card + Merit List</option>
                        <option value="lottery">Digital Lottery Selection</option>
                      </select>
                    </div>

                    {draft.screeningMethod === 'written_exam' && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-outline-variant/15">
                        <div>
                          <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                            Exam Date
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 12 Dec 2026"
                            value={draft.examDate || ''}
                            onChange={(e) =>
                              updateClassDraft(cls.id, (p) => ({ ...p, examDate: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                            Exam Time
                          </label>
                          <input
                            type="text"
                            placeholder="10:00 AM - 12:00 PM"
                            value={draft.examTime || ''}
                            onChange={(e) =>
                              updateClassDraft(cls.id, (p) => ({ ...p, examTime: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                            Venue
                          </label>
                          <input
                            type="text"
                            placeholder="Main Campus"
                            value={draft.examVenue || ''}
                            onChange={(e) =>
                              updateClassDraft(cls.id, (p) => ({ ...p, examVenue: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                            Total Marks
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={draft.totalMarks ?? 100}
                            onChange={(e) =>
                              updateClassDraft(cls.id, (p) => ({
                                ...p,
                                totalMarks: Math.max(1, Number(e.target.value) || 100),
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs font-mono font-bold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                            Pass Marks
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={draft.passMarks ?? 40}
                            onChange={(e) =>
                              updateClassDraft(cls.id, (p) => ({
                                ...p,
                                passMarks: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs font-mono font-bold tabular-nums"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Itemized Breakdown Builder */}
                  <div className="space-y-2 pt-2 border-t border-outline-variant/15">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px] uppercase tracking-wider text-on-surface-variant">
                        Receipt Fee Breakdown Items
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateClassDraft(cls.id, (p) => ({
                            ...p,
                            admissionFeeBreakdown: [
                              ...(p.admissionFeeBreakdown ?? cls.admissionFeeBreakdown ?? []),
                              { label: 'Session / Form Fee', amount: 500 },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 text-primary-container font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Line Item
                      </button>
                    </div>

                    {breakdown.length > 0 && (
                      <div className="space-y-1.5">
                        {breakdown.map((item: AdmissionFeeItem, idx: number) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={item.label}
                              placeholder="Fee head label"
                              onChange={(e) => {
                                const next = breakdown.map((row, i) =>
                                  i === idx ? { ...row, label: e.target.value } : row
                                );
                                updateClassDraft(cls.id, (p) => ({
                                  ...p,
                                  admissionFeeBreakdown: next,
                                }));
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                            />
                            <input
                              type="number"
                              min={0}
                              value={item.amount}
                              onChange={(e) => {
                                const next = breakdown.map((row, i) =>
                                  i === idx
                                    ? { ...row, amount: Math.max(0, Number(e.target.value) || 0) }
                                    : row
                                );
                                const sum = next.reduce((acc, r) => acc + r.amount, 0);
                                updateClassDraft(cls.id, (p) => ({
                                  ...p,
                                  admissionFeeBreakdown: next,
                                  newAdmissionFee: sum,
                                  reAdmissionFee: sum,
                                }));
                              }}
                              className="w-24 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums text-right"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = breakdown.filter((_, i) => i !== idx);
                                updateClassDraft(cls.id, (p) => ({
                                  ...p,
                                  admissionFeeBreakdown: next,
                                }));
                              }}
                              className="p-1 text-error hover:bg-error-container/20 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: FIELD CONTROL MATRIX, POST-SUBMIT INSTRUCTIONS, SIGNATORIES & ADMIT DESIGNER */}
      {subTab === 'form-design' && (
        <form onSubmit={handleSaveFormDesign} className="space-y-5 no-print">
          {/* Studio Sub-Navigation + Global Save */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-surface-container-low p-1 rounded-xl border border-outline-variant/20">
              <button
                type="button"
                onClick={() => setDesignSection('fields')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  designSection === 'fields'
                    ? 'bg-primary-container text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                Form Field Control Matrix
              </button>
              <button
                type="button"
                onClick={() => setDesignSection('instructions')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  designSection === 'instructions'
                    ? 'bg-primary-container text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                Instructions &amp; Signatories
              </button>
              <button
                type="button"
                onClick={() => setDesignSection('admit')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  designSection === 'admit'
                    ? 'bg-primary-container text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                Admit Card Designer
              </button>
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold shadow-sm cursor-pointer shrink-0"
            >
              <Save className="w-4 h-4" />
              Save All Admission Settings
            </button>
          </div>

          {/* PANEL A: ADMISSION FORM FIELD CONTROL MATRIX */}
          {designSection === 'fields' && (
            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant/20 pb-3.5">
                <div>
                  <h2 className="text-base font-bold text-on-surface">
                    New Admission Form Field Control (Independent from Master SIS)
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Control which SIS student fields are <strong>Required</strong>,{' '}
                    <strong>Optional</strong>, or <strong>Hidden</strong> specifically on the New Admission application form without altering enrolled Student Management rules.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSyncAdmissionFieldsFromSis}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Sync Defaults from SIS
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {ADMISSION_CONTROLLABLE_SCHEMA_FIELDS.map((field) => {
                  const locked = ADMISSION_LOCKED_REQUIRED_KEYS.has(field.key);
                  const sisReq = sisMasterSchema.fields[field.key] || field.defaultRequirement;
                  const currentReq: StudentFieldRequirement = locked
                    ? 'required'
                    : admissionSchemaConfig.fields[field.key] || sisReq;

                  return (
                    <div
                      key={field.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/20"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-on-surface flex items-center gap-1.5">
                          <span className="truncate">{field.label}</span>
                          {locked && <Lock className="w-3 h-3 text-on-surface-variant shrink-0" />}
                        </div>
                        <div className="text-[10px] text-on-surface-variant capitalize mt-0.5">
                          Section: {field.section} &bull; SIS Master:{' '}
                          <span className="font-semibold">{sisReq}</span>
                        </div>
                      </div>

                      <div className="inline-flex rounded-lg border border-outline-variant/30 bg-white p-0.5 shrink-0">
                        {(['required', 'optional', 'hidden'] as const).map((reqOption) => {
                          const active = currentReq === reqOption;
                          return (
                            <button
                              key={reqOption}
                              type="button"
                              disabled={locked}
                              onClick={() =>
                                setAdmissionSchemaConfig((prev) => ({
                                  ...prev,
                                  fields: {
                                    ...prev.fields,
                                    [field.key]: reqOption,
                                  },
                                }))
                              }
                              className={`px-2 py-1 rounded-md text-[10px] font-bold capitalize transition-colors ${
                                locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                              } ${
                                active
                                  ? reqOption === 'required'
                                    ? 'bg-primary-container text-on-primary'
                                    : reqOption === 'hidden'
                                    ? 'bg-slate-800 text-white'
                                    : 'bg-secondary text-on-secondary'
                                  : 'text-on-surface-variant hover:text-on-surface'
                              }`}
                            >
                              {reqOption === 'required'
                                ? 'Req'
                                : reqOption === 'optional'
                                ? 'Opt'
                                : 'Hide'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* SIS Custom Fields Override (if defined in Student Settings) */}
              {(admissionSchemaConfig.customFields || []).length > 0 && (
                <div className="space-y-2.5 pt-3 border-t border-outline-variant/20 text-xs">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Inherited SIS Custom Fields Visibility
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {(admissionSchemaConfig.customFields || []).map((cf, idx) => {
                      const req = cf.requirement || (cf.required ? 'required' : 'optional');
                      return (
                        <div
                          key={cf.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant/20"
                        >
                          <span className="font-semibold text-on-surface truncate">{cf.label}</span>
                          <div className="inline-flex rounded-lg border border-outline-variant/30 bg-white p-0.5 shrink-0">
                            {(['required', 'optional', 'hidden'] as const).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => {
                                  const nextCustom = (admissionSchemaConfig.customFields || []).map(
                                    (item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            requirement: opt,
                                            required: opt === 'required',
                                          }
                                        : item
                                  );
                                  setAdmissionSchemaConfig((prev) => ({
                                    ...prev,
                                    customFields: nextCustom,
                                  }));
                                }}
                                className={`px-2 py-1 rounded-md text-[10px] font-bold capitalize cursor-pointer ${
                                  req === opt
                                    ? 'bg-primary-container text-on-primary'
                                    : 'text-on-surface-variant'
                                }`}
                              >
                                {opt === 'required' ? 'Req' : opt === 'optional' ? 'Opt' : 'Hide'}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Admission-Specific Dynamic Questions */}
              <div className="space-y-3 pt-3 border-t border-outline-variant/20">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Extra Admission-Specific Questions
                </h3>
                <div className="space-y-2">
                  {customFields.map((cf, idx) => (
                    <div
                      key={cf.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 text-xs"
                    >
                      <span className="font-semibold text-on-surface">{cf.label}</span>
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cf.required}
                            onChange={(e) => {
                              const next = [...customFields];
                              next[idx] = { ...next[idx], required: e.target.checked };
                              setCustomFields(next);
                            }}
                          />
                          <span>Required</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setCustomFields(customFields.filter((x) => x.id !== cf.id))}
                          className="text-error font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="New admission-only question (e.g. Guardian Monthly Income or Bus Stop)"
                    value={newFieldLabel}
                    onChange={(e) => setNewFieldLabel(e.target.value)}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newFieldLabel.trim()) return;
                      setCustomFields([
                        ...customFields,
                        { id: `cf-${Date.now()}`, label: newFieldLabel.trim(), required: false },
                      ]);
                      setNewFieldLabel('');
                    }}
                    className="px-4 py-2 rounded-xl bg-secondary text-on-secondary text-xs font-bold cursor-pointer"
                  >
                    Add Field
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PANEL B: FORM COPY, POST-SUBMIT INSTRUCTIONS & MULTI-ROLE SIGNATORIES */}
          {designSection === 'instructions' && (
            <div className="space-y-5">
              {/* Public Form Copy & Post-Submission Confirmation Screen Instructions */}
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 sm:p-6 space-y-4 text-xs">
                <h2 className="text-base font-bold text-on-surface border-b border-outline-variant/20 pb-3">
                  Public Form Header &amp; Post-Submission Guidance
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Application Form Heading
                    </label>
                    <input
                      type="text"
                      value={formHeading}
                      onChange={(e) => setFormHeading(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Post-Submit Confirmation Headline
                    </label>
                    <input
                      type="text"
                      value={postSubmitInstructions.headline}
                      onChange={(e) =>
                        setPostSubmitInstructions((prev) => ({ ...prev, headline: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Pre-Submit Instructions (Shown above Application Form)
                    </label>
                    <textarea
                      rows={2}
                      value={formInstructions}
                      onChange={(e) => setFormInstructions(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Cash Counter Payment Instructions (Post-Submit &amp; A4 Slip)
                    </label>
                    <textarea
                      rows={3}
                      value={postSubmitInstructions.cashCounterSteps}
                      onChange={(e) =>
                        setPostSubmitInstructions((prev) => ({
                          ...prev,
                          cashCounterSteps: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      MFS TrxID Verification Instructions (bKash / Nagad / Rocket)
                    </label>
                    <textarea
                      rows={3}
                      value={postSubmitInstructions.mfsVerificationSteps}
                      onChange={(e) =>
                        setPostSubmitInstructions((prev) => ({
                          ...prev,
                          mfsVerificationSteps: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Admit Card Download Instructions (Post-Submit Screen)
                    </label>
                    <textarea
                      rows={2}
                      value={postSubmitInstructions.admitDownloadNote}
                      onChange={(e) =>
                        setPostSubmitInstructions((prev) => ({
                          ...prev,
                          admitDownloadNote: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Admissions Helpdesk / Contact Note
                    </label>
                    <textarea
                      rows={2}
                      value={postSubmitInstructions.helplineText || ''}
                      onChange={(e) =>
                        setPostSubmitInstructions((prev) => ({
                          ...prev,
                          helplineText: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Multi-Role Document Signatories */}
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 sm:p-6 space-y-4 text-xs">
                <div>
                  <h2 className="text-base font-bold text-on-surface">
                    Official Document Signatories (Application Slip, Admit Card &amp; Payment Receipt)
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Select Principal, Headmaster, Convener, Coordinator, or a custom designation per printed document.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {(
                    [
                      {
                        key: 'applicationForm',
                        title: 'Application & Re-admission Slip',
                        subtitle: 'Appears on A4 Application / Re-admission Form footer',
                      },
                      {
                        key: 'admitCard',
                        title: 'Admission Test Admit Card',
                        subtitle: 'Appears on candidate Examination Entry Pass',
                      },
                      {
                        key: 'paymentReceipt',
                        title: 'Dual-Copy Payment Receipt',
                        subtitle: 'Appears on Student & Institute Copy Money Receipt',
                      },
                    ] as const
                  ).map(({ key, title, subtitle }) => {
                    const slot: AdmissionDocumentSignatory = signatories[key];
                    const updateSlot = (patch: Partial<AdmissionDocumentSignatory>) =>
                      setSignatories((prev) => ({
                        ...prev,
                        [key]: { ...prev[key], ...patch },
                      }));

                    return (
                      <div
                        key={key}
                        className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/25 space-y-3"
                      >
                        <div className="border-b border-outline-variant/20 pb-2">
                          <div className="font-bold text-sm text-on-surface">{title}</div>
                          <div className="text-[10px] text-on-surface-variant">{subtitle}</div>
                        </div>

                        <div>
                          <label className="block font-semibold text-on-surface-variant mb-1">
                            Designation Preset
                          </label>
                          <select
                            value={slot.designationPreset}
                            onChange={(e) =>
                              updateSlot({
                                designationPreset: e.target.value as SignatoryDesignationPreset,
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/30 font-semibold"
                          >
                            {SIGNATORY_DESIGNATION_PRESETS.map((preset) => (
                              <option key={preset} value={preset}>
                                {preset}
                              </option>
                            ))}
                          </select>
                        </div>

                        {slot.designationPreset === 'Custom' && (
                          <div>
                            <label className="block font-semibold text-on-surface-variant mb-1">
                              Custom Designation Title
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Secretary, Academic Council"
                              value={slot.customDesignation || ''}
                              onChange={(e) => updateSlot({ customDesignation: e.target.value })}
                              className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/30"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block font-semibold text-on-surface-variant mb-1">
                            Signatory Person Name (Optional)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Prof. Md. Shahidul Islam"
                            value={slot.personName || ''}
                            onChange={(e) => updateSlot({ personName: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/30"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-on-surface-variant mb-1">
                            Digital Signature Image URL (Optional)
                          </label>
                          <input
                            type="url"
                            placeholder="https://..."
                            value={slot.signatureImageUrl || ''}
                            onChange={(e) => updateSlot({ signatureImageUrl: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/30 font-mono text-[11px]"
                          />
                        </div>

                        <label className="flex items-center gap-2 pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(slot.showSchoolSeal)}
                            onChange={(e) => updateSlot({ showSchoolSeal: e.target.checked })}
                            className="w-4 h-4 accent-primary-container"
                          />
                          <span className="font-semibold text-on-surface">
                            Show Official Institute Seal Box
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* PANEL C: ADMIT CARD DESIGNER + LIVE PREVIEW */}
          {designSection === 'admit' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Left Controls */}
              <div className="xl:col-span-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
                  <div className="flex items-center gap-2 font-bold text-sm text-on-surface">
                    <Palette className="w-4 h-4 text-primary-container" />
                    Admit Card Layout &amp; Fields
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const sample = examCandidates[0] ||
                        admissions.find((a) => a.applicationType !== 're-admission') || {
                          id: 'preview-sample',
                          applicantName: 'Sadia Afrin',
                          applicantInitials: 'SA',
                          banglaName: 'সাদিয়া আফরিন',
                          applicationCode: 'APP-2027-0104',
                          applicationType: 'new',
                          targetAcademicYear: annTargetYear || activeAcademicYear,
                          grade: examFilterGrade === 'ALL' ? 'Class 6' : examFilterGrade,
                          shift: 'Morning',
                          group: 'General',
                          fatherName: 'Md. Rafiqul Islam',
                          motherName: 'Nasrin Akter',
                          dateOfBirth: '2014-05-12',
                          phone: '01711223344',
                          appliedTime: 'Today',
                          score: 'Pending',
                          status: 'Approved',
                          testRollNumber: 'ADM-27-1001',
                          examRoom: 'Hall 101',
                          seatNumber: '012',
                          admitCardIssued: true,
                          paymentSummary: {
                            feeAmount: 300,
                            paidAmount: 300,
                            paymentChannel: 'Cash',
                            paymentStatus: 'Paid',
                          },
                        };
                      setPreviewAdmitApp(sample);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Test Print
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Paper Print Layout
                    </label>
                    <select
                      value={admitCardTemplate.paperLayout}
                      onChange={(e) =>
                        setAdmitCardTemplate((prev) => ({
                          ...prev,
                          paperLayout: e.target.value as AdmitCardTemplateConfig['paperLayout'],
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="single-a4">Single Full A4 Card</option>
                      <option value="two-up-a4">2-up Half A4 (Batch Cut)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Border Frame Style
                    </label>
                    <select
                      value={admitCardTemplate.borderStyle}
                      onChange={(e) =>
                        setAdmitCardTemplate((prev) => ({
                          ...prev,
                          borderStyle: e.target.value as AdmitCardTemplateConfig['borderStyle'],
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="double">Classic Double Border</option>
                      <option value="classic">Solid Executive Frame</option>
                      <option value="minimal">Clean Minimal Line</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Card Title Banner
                    </label>
                    <input
                      type="text"
                      value={admitCardTemplate.title}
                      onChange={(e) =>
                        setAdmitCardTemplate((prev) => ({ ...prev, title: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Subtitle (Optional)
                    </label>
                    <input
                      type="text"
                      value={admitCardTemplate.subtitle || ''}
                      onChange={(e) =>
                        setAdmitCardTemplate((prev) => ({ ...prev, subtitle: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                    />
                  </div>
                </div>

                {/* Color Theme Swatches */}
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1.5">
                    Header &amp; Frame Accent Theme
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'slate', label: 'Slate', dot: 'bg-slate-900' },
                        { id: 'navy', label: 'Navy', dot: 'bg-[#003b66]' },
                        { id: 'emerald', label: 'Emerald', dot: 'bg-[#004930]' },
                        { id: 'maroon', label: 'Maroon', dot: 'bg-[#781f00]' },
                      ] as const
                    ).map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() =>
                          setAdmitCardTemplate((prev) => ({ ...prev, accentColor: theme.id }))
                        }
                        className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border font-bold cursor-pointer ${
                          admitCardTemplate.accentColor === theme.id
                            ? 'border-primary-container bg-primary-container/10 text-on-surface'
                            : 'border-outline-variant/25 bg-surface-container-low text-on-surface-variant'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${theme.dot}`} />
                        <span>{theme.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Field & Visual Toggles */}
                <div className="space-y-2 pt-2 border-t border-outline-variant/20">
                  <div className="font-bold text-[11px] uppercase tracking-wider text-on-surface-variant">
                    Visible Card Elements
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['showCrest', 'Institute Crest'],
                        ['showWatermark', 'Crest Watermark'],
                        ['showPhoto', 'Candidate Photo'],
                        ['showQrVerification', 'QR Verify Code'],
                        ['showBanglaName', 'Bangla Name'],
                        ['showParents', 'Father & Mother'],
                        ['showDob', 'Date of Birth'],
                        ['showPhone', 'Contact Mobile'],
                        ['showShiftGroup', 'Shift & Group'],
                        ['showRoomSeat', 'Room & Seat No.'],
                      ] as const
                    ).map(([toggleKey, label]) => (
                      <label
                        key={toggleKey}
                        className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low border border-outline-variant/20 cursor-pointer"
                      >
                        <span className="font-semibold text-on-surface">{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(admitCardTemplate[toggleKey])}
                          onChange={(e) =>
                            setAdmitCardTemplate((prev) => ({
                              ...prev,
                              [toggleKey]: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 accent-primary-container"
                        />
                      </label>
                    ))}
                  </div>

                  {admitCardTemplate.showWatermark && (
                    <div className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/20">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-on-surface-variant">
                          Watermark Opacity
                        </span>
                        <span className="font-mono font-bold tabular-nums">
                          {admitCardTemplate.watermarkOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={18}
                        step={1}
                        value={admitCardTemplate.watermarkOpacity}
                        onChange={(e) =>
                          setAdmitCardTemplate((prev) => ({
                            ...prev,
                            watermarkOpacity: Number(e.target.value) || 6,
                          }))
                        }
                        className="w-full accent-primary-container"
                      />
                    </div>
                  )}
                </div>

                {/* Editable Candidate Instructions */}
                <div className="space-y-2 pt-2 border-t border-outline-variant/20">
                  <div className="font-bold text-[11px] uppercase tracking-wider text-on-surface-variant">
                    Examination Hall Instructions
                  </div>
                  <div className="space-y-1.5">
                    {admitCardTemplate.instructions.map((line, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={line}
                          onChange={(e) => {
                            const next = admitCardTemplate.instructions.map((l, idx) =>
                              idx === i ? e.target.value : l
                            );
                            setAdmitCardTemplate((prev) => ({ ...prev, instructions: next }));
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setAdmitCardTemplate((prev) => ({
                              ...prev,
                              instructions: prev.instructions.filter((_, idx) => idx !== i),
                            }))
                          }
                          className="p-1.5 text-error hover:bg-error-container/20 rounded-lg cursor-pointer"
                          title="Remove instruction"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add instruction line..."
                      value={newAdmitInstruction}
                      onChange={(e) => setNewAdmitInstruction(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newAdmitInstruction.trim()) return;
                        setAdmitCardTemplate((prev) => ({
                          ...prev,
                          instructions: [...prev.instructions, newAdmitInstruction.trim()],
                        }));
                        setNewAdmitInstruction('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-secondary text-on-secondary text-[11px] font-bold cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Live Interactive A4 Sheet Preview */}
              <div className="xl:col-span-7 rounded-2xl bg-surface-container-low border border-outline-variant/25 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-on-surface">
                    Live Admit Card Preview ({admitCardTemplate.paperLayout === 'two-up-a4' ? '2-up Compact A4' : 'Single Full A4'})
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Signatory synced from Instructions &amp; Signatories tab
                  </span>
                </div>
                <div className="bg-slate-200/70 rounded-xl p-3 sm:p-4 overflow-x-auto">
                  <AdmitCardSheet
                    application={
                      examCandidates[0] ||
                      admissions.find((a) => a.applicationType !== 're-admission') || {
                        id: 'preview-sample',
                        applicantName: 'Sadia Afrin',
                        applicantInitials: 'SA',
                        banglaName: 'সাদিয়া আফরিন',
                        applicationCode: 'APP-2027-0104',
                        applicationType: 'new',
                        targetAcademicYear: annTargetYear || activeAcademicYear,
                        grade: examFilterGrade === 'ALL' ? 'Class 6' : examFilterGrade,
                        shift: 'Morning',
                        group: 'General',
                        fatherName: 'Md. Rafiqul Islam',
                        motherName: 'Nasrin Akter',
                        dateOfBirth: '2014-05-12',
                        phone: '01711223344',
                        appliedTime: 'Today',
                        score: 'Pending',
                        status: 'Approved',
                        testRollNumber: 'ADM-27-1001',
                        examRoom: 'Hall 101',
                        seatNumber: '012',
                        admitCardIssued: true,
                      }
                    }
                    cmsConfig={cmsConfig}
                    classObj={selectedExamClassObj}
                    admissionFormConfig={{
                      ...admissionFormConfig,
                      admitCardTemplate,
                      signatories,
                    }}
                    templateOverride={admitCardTemplate}
                  />
                </div>
              </div>
            </div>
          )}
        </form>
      )}

      {/* RE-ADMISSION PRE-FILLED STUDENT SCHEMA FORM MODAL */}
      {reAdmissionStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex items-start justify-center no-print">
          <div className="bg-surface-container-lowest rounded-3xl w-full max-w-4xl shadow-2xl border border-outline-variant/25 overflow-hidden my-4">
            <div className="px-6 py-4 border-b border-outline-variant/20 bg-surface-container-low/60 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                  Admin Counter &bull; Promoted Student Re-Admission
                </div>
                <h3 className="text-base font-bold text-on-surface">
                  Complete Re-admission: {reAdmissionStudent.fullName} ({reAdmissionStudent.systemId})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReAdmissionStudent(null)}
                className="p-2 rounded-xl hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6">
              <StudentSchemaAdmissionForm
                mode="re-admission"
                actor="admin"
                academicClasses={academicClasses}
                subjects={subjects}
                instituteRules={instituteRules}
                admissionFormConfig={admissionFormConfig}
                mfsConfig={mfsConfig}
                prefillStudent={reAdmissionStudent}
                reAdmissionContext={reAdmissionStudent.reAdmissionState}
                linkedStudentId={reAdmissionStudent.id}
                onSuccess={(res) => {
                  void refreshFromServer();
                  setReAdmissionStudent(null);
                  setSlipModal({ application: res.application, invoice: res.invoice });
                  showToast(
                    `Re-admission recorded for ${res.application.applicantName} (${res.application.applicationCode}).`
                  );
                }}
                onCancel={() => setReAdmissionStudent(null)}
              />
            </div>
          </div>
        </div>
      )}

      {/* NEW WALK-IN ADMISSION MODAL */}
      {showWalkInModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex items-start justify-center no-print">
          <div className="bg-surface-container-lowest rounded-3xl w-full max-w-4xl shadow-2xl border border-outline-variant/25 overflow-hidden my-4">
            <div className="px-6 py-4 border-b border-outline-variant/20 bg-surface-container-low/60 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-primary-container">
                  Admin Office &bull; Walk-in / Counter Admission
                </div>
                <h3 className="text-base font-bold text-on-surface">
                  New Student Admission &amp; Fee Collection Form
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWalkInModal(false)}
                className="p-2 rounded-xl hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6">
              <StudentSchemaAdmissionForm
                mode="new"
                actor="admin"
                academicClasses={academicClasses}
                subjects={subjects}
                instituteRules={instituteRules}
                admissionFormConfig={admissionFormConfig}
                mfsConfig={mfsConfig}
                onSuccess={(res) => {
                  void refreshFromServer();
                  setShowWalkInModal(false);
                  setSlipModal({ application: res.application, invoice: res.invoice });
                  showToast(
                    `Admission application ${res.application.applicationCode} created.`
                  );
                }}
                onCancel={() => setShowWalkInModal(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* EDIT APPLICANT MODAL */}
      {editingApp && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
              <h3 className="text-base font-bold">Edit Applicant ({editingApp.applicationCode})</h3>
              <button type="button" onClick={() => setEditingApp(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditApplicant} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Applicant Name</label>
                  <input
                    type="text"
                    required
                    value={editingApp.applicantName}
                    onChange={(e) => setEditingApp({ ...editingApp, applicantName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Gender</label>
                  <select
                    value={editingApp.gender || 'Male'}
                    onChange={(e) =>
                      setEditingApp({ ...editingApp, gender: e.target.value as GenderType })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Father&apos;s Name</label>
                  <input
                    type="text"
                    value={editingApp.fatherName || ''}
                    onChange={(e) => setEditingApp({ ...editingApp, fatherName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="text"
                    value={editingApp.phone || ''}
                    onChange={(e) => setEditingApp({ ...editingApp, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Applying Class</label>
                  <input
                    type="text"
                    value={editingApp.grade}
                    onChange={(e) => setEditingApp({ ...editingApp, grade: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Admission Score</label>
                  <input
                    type="text"
                    value={editingApp.score}
                    onChange={(e) => setEditingApp({ ...editingApp, score: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingApp(null)} className="px-4 py-2 rounded-xl text-on-surface-variant cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-primary-container text-on-primary font-bold cursor-pointer">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIT TO CLASS WITH ROLL MODAL */}
      {admittingApp && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
              <h3 className="text-base font-bold">Admit Candidate to Class</h3>
              <button type="button" onClick={() => setAdmittingApp(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Assign <strong>{admittingApp.applicantName}</strong> ({admittingApp.applicationCode}) directly into the official Student Register with a dedicated Roll Number.
            </p>
            <form onSubmit={handleConfirmAdmit} className="space-y-3 text-xs">
              {admitError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {admitError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Target Class</label>
                  <select
                    value={targetClass}
                    onChange={(e) => {
                      const nextCls = e.target.value;
                      const clsObj = academicClasses.find((c) => c.name === nextCls);
                      const clsGroups = clsObj?.groups || ['General'];
                      const nextGrp = clsGroups.includes(targetGroup)
                        ? targetGroup
                        : clsGroups[0] || 'General';
                      const clsSections = getEffectiveSectionsForClassGroup(clsObj, nextGrp);
                      const nextSec = clsSections.includes(targetSection)
                        ? targetSection
                        : clsSections[0] || 'Common';
                      setTargetClass(nextCls);
                      setTargetSection(nextSec);
                      setTargetGroup(nextGrp);
                      setTargetRoll(getNextRollForClassSection(nextCls, nextSec));
                      setAdmitError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                  >
                    {academicClasses.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cohort / Section</label>
                  {(() => {
                    const clsObj = academicClasses.find((c) => c.name === targetClass);
                    const admitSections = getEffectiveSectionsForClassGroup(clsObj, targetGroup);
                    if (isSingleBatchCohort(admitSections)) {
                      return (
                        <div className="w-full px-3 py-2 rounded-xl bg-secondary-fixed/50 border border-outline-variant/25 font-semibold text-on-secondary-container">
                          {formatGroupSectionDisplay(targetGroup, admitSections[0] || 'Common')}
                        </div>
                      );
                    }
                    return (
                      <select
                        value={
                          admitSections.includes(targetSection)
                            ? targetSection
                            : admitSections[0] || 'Common'
                        }
                        onChange={(e) => {
                          const nextSec = e.target.value;
                          setTargetSection(nextSec);
                          setTargetRoll(getNextRollForClassSection(targetClass, nextSec));
                          setAdmitError(null);
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                      >
                        {admitSections.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec === 'Common'
                              ? 'Combined'
                              : formatGroupSectionDisplay(targetGroup, sec)}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Shift</label>
                  <select
                    value={targetShift}
                    onChange={(e) => setTargetShift(e.target.value as ShiftType)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  >
                    {(academicClasses.find((c) => c.name === targetClass)?.shifts || ['Morning', 'Day']).map((shf) => (
                      <option key={shf} value={shf}>{shf}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Group</label>
                  <select
                    value={targetGroup}
                    onChange={(e) => {
                      const nextGrp = e.target.value as AcademicGroup;
                      const clsObj = academicClasses.find((c) => c.name === targetClass);
                      const clsSections = getEffectiveSectionsForClassGroup(clsObj, nextGrp);
                      const nextSec = clsSections.includes(targetSection)
                        ? targetSection
                        : clsSections[0] || 'Common';
                      setTargetGroup(nextGrp);
                      setTargetSection(nextSec);
                      setTargetRoll(getNextRollForClassSection(targetClass, nextSec));
                      setAdmitError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  >
                    {(academicClasses.find((c) => c.name === targetClass)?.groups || ['General']).map((grp) => (
                      <option key={grp} value={grp}>{grp}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold">Student ID (Optional Override)</label>
                    <span className="text-[11px] font-mono font-bold text-primary-container bg-primary-container/10 px-2 py-0.5 rounded-md">
                      Auto: {previewStudentId}
                    </span>
                  </div>
                  <input
                    type="text"
                    placeholder={`Leave blank for auto ID (${previewStudentId})`}
                    value={targetStudentId}
                    onChange={(e) => {
                      setTargetStudentId(e.target.value.replace(/[\s-]/g, '').toUpperCase());
                      setAdmitError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tracking-wider uppercase"
                  />
                  <p className="text-[11px] text-on-surface-variant mt-1">
                    Format: <span className="font-mono font-semibold">{studentIdPrefix.replace(/[\s-]/g, '').toUpperCase() || 'AG'}{resolveAcademicYearDigits(activeAcademicYear)}XXXX</span>
                  </p>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Assigned Class Roll Number *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={targetRoll}
                    onChange={(e) => {
                      setTargetRoll(parseInt(e.target.value, 10) || 1);
                      setAdmitError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold text-primary-container tabular-nums"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdmittingApp(null)} className="px-4 py-2 rounded-xl text-on-surface-variant cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-primary-container text-on-primary font-bold cursor-pointer">
                  Enroll &amp; Assign Roll
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE A4 SLIP MODAL */}
      {slipModal && (
        <AdmissionApplicationSlipModal
          cmsConfig={cmsConfig}
          admissionFormConfig={admissionFormConfig}
          application={slipModal.application}
          invoice={slipModal.invoice}
          onClose={() => setSlipModal(null)}
          onOpenReceipt={() => {
            setReceiptModal(slipModal);
            setSlipModal(null);
          }}
        />
      )}

      {/* PRINTABLE DUAL-COPY A4 RECEIPT MODAL */}
      {receiptModal && (
        <DualCopyPaymentReceiptModal
          cmsConfig={cmsConfig}
          admissionFormConfig={admissionFormConfig}
          invoice={receiptModal.invoice}
          application={receiptModal.application}
          onClose={() => setReceiptModal(null)}
          onViewSlip={
            receiptModal.application
              ? () => {
                  setSlipModal({
                    application: receiptModal.application!,
                    invoice: receiptModal.invoice,
                  });
                  setReceiptModal(null);
                }
              : undefined
          }
        />
      )}
      {/* PRINTABLE ADMISSION TEST ADMIT CARD MODAL */}
      {admitCardApp && (
        <AdmissionAdmitCardModal
          application={admitCardApp}
          cmsConfig={cmsConfig}
          admissionFormConfig={admissionFormConfig}
          classObj={resolveClassForAdmissionSession(
            academicClasses,
            admitCardApp.grade,
            admitCardApp.targetAcademicYear,
            instituteRules
          )}
          onClose={() => setAdmitCardApp(null)}
        />
      )}

      {/* LIVE DESIGNER TEST-PRINT ADMIT CARD PREVIEW MODAL */}
      {previewAdmitApp && (
        <AdmissionAdmitCardModal
          application={previewAdmitApp}
          cmsConfig={cmsConfig}
          admissionFormConfig={{
            ...admissionFormConfig,
            admitCardTemplate,
            signatories,
          }}
          classObj={selectedExamClassObj}
          allowUnpaidPreview={true}
          onClose={() => setPreviewAdmitApp(null)}
        />
      )}

      {/* BULK ADMIT CARD BATCH PRINT MODAL */}
      {bulkAdmitApps && bulkAdmitApps.length > 0 && (
        <BulkAdmitCardPrintModal
          applications={bulkAdmitApps}
          cmsConfig={cmsConfig}
          academicClasses={academicClasses}
          admissionFormConfig={admissionFormConfig}
          title={`Batch Admit Cards — ${examFilterGrade === 'ALL' ? 'All Classes' : examFilterGrade}${
            examFilterYear !== 'ALL' ? ` (${examFilterYear})` : ''
          }`}
          onClose={() => setBulkAdmitApps(null)}
        />
      )}
    </div>
  );
}
