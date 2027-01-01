'use client';

import React, { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  CalendarCheck2,
  ChevronDown,
  Download,
  Printer,
  FileSpreadsheet,
  UploadCloud,
  Eye,
  EyeOff,
  Filter,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import {
  classMatchesEnabledWings,
  classSupportsGroups,
  deduplicateClassesByName,
  findAcademicClassForContext,
  formatCleanMark,
  formatDateDDMMYYYY,
  formatGroupSectionDisplay,
  formatSubjectGroupsLabel,
  getActiveSubjectCustomComponents,
  getAutoRoutedSubjectsForStudent,
  getClassSelectableGroups,
  getEffectiveConversionPercent,
  getEffectiveSectionsForClassGroup,
  getInstituteAcademicSessions,
  getStudentEffectiveExaminer,
  isSingleBatchCohort,
  isStudentGenderEligibleForSubject,
  isSubjectComponentEnabled,
  resolveSubjectCTConfig,
  sortSubjectsByOrder,
  subjectAppliesToGroup,
  subjectAppliesToStudent,
} from '@/lib/academic-helpers';
import { AcademicGroup, ExamRoutineItem, MarkEntry, SavedTabulationRecord } from '@/lib/types';
import {
  evaluateSubjectResult,
  compileStudentExamRecord,
  compileJoinedExamRecord,
  computeClassAndSectionMeritRanks,
  resolveExamGradingMode,
} from '@/lib/grading-engine';
import { generateQrDataUrl } from '@/lib/qr';
import { downloadMarksheetAsPdf, printMarksheetDocument } from '@/lib/marksheet-pdf';
import { isTeachingStaff } from '@/lib/teacher-helpers';
import {
  downloadSubjectMarksExcelTemplate,
  ExcelMarkPreviewRow,
  parseAndValidateSubjectMarksExcel,
} from '@/lib/excel-marks';
import type { ExamReportViewId } from '@/components/admin/ExamReportsPanel';
import { computeSubjectHighestMarksMap } from '@/lib/exam-reports';

const MarksheetDesignerPanel = dynamic(
  () => import('@/components/admin/MarksheetDesignerPanel'),
  { ssr: false }
);
const MarksheetDocument = dynamic(
  () => import('@/components/common/MarksheetDocument'),
  { ssr: false }
);
const ExcelMarkImportModal = dynamic(
  () => import('@/components/admin/ExcelMarkImportModal'),
  { ssr: false }
);
const ExamReportsPanel = dynamic(
  () => import('@/components/admin/ExamReportsPanel'),
  { ssr: false }
);

type ExamSubTab =
  | 'announcements'
  | 'registration-examiners'
  | 'mark-entry'
  | 'tabulation-joined'
  | 'stationery-signatories'
  | 'preview-marksheet';

export default function ExaminationsTab() {
  const { isHydrated } = useERPStore();
  return <ExaminationsTabInner key={isHydrated ? 'hydrated' : 'ssr'} />;
}

function ExaminationsTabInner() {
  const {
    state,
    createExam,
    updateExam,
    unpublishExam,
    deleteExam,
    updateExamRoutineItem,
    saveMarkEntries,
    lockExamRoster,
    unlockExamRoster,
    sendMarksToTabulation,
    bulkSendMarksToTabulation,
    recallMarksFromTabulation,
    saveExamTabulation,
    updateCMSConfig,
    bulkUpdateStudentSubjects,
    setExaminerAssignment,
    removeExaminerAssignment,
  } = useERPStore();
  const { exams, subjects, students, markEntries, teachers, cmsConfig, academicClasses, instituteRules } = state;
  const combinePairedPapers = instituteRules?.combinePairedPapersInResult ?? true;
  const pairedPaperPassPolicy = instituteRules?.pairedPaperPassPolicy ?? 'combined';
  const activeSessionYear = instituteRules?.activeAcademicYear || new Date().getFullYear().toString();
  const wingClasses = academicClasses.filter((c) => classMatchesEnabledWings(c, instituteRules));
  const rawVisibleClasses = wingClasses.length > 0 ? wingClasses : academicClasses;
  const visibleClasses = deduplicateClassesByName(
    rawVisibleClasses,
    activeSessionYear,
    instituteRules
  );
  const teachingStaff = teachers.filter((t) => isTeachingStaff(t));

  const instituteSessions = useMemo(
    () => getInstituteAcademicSessions(instituteRules),
    [instituteRules]
  );
  const defaultSessionYear = useMemo(
    () =>
      instituteSessions.find((s) => s.isCurrent)?.year ||
      instituteSessions[0]?.year ||
      activeSessionYear,
    [instituteSessions, activeSessionYear]
  );
  const academicYearOptions = useMemo(
    () => instituteSessions.map((s) => s.year),
    [instituteSessions]
  );

  const defaultSignatories = [
    {
      id: 'sig-1',
      title: 'Class Teacher',
      name: 'Class Teacher',
      designation: 'Class Teacher',
      signatureImgUrl: '',
      enabled: true,
    },
    {
      id: 'sig-2',
      title: 'Controller of Examinations',
      name: 'Exam Controller',
      designation: 'Controller of Examinations',
      signatureImgUrl: '',
      enabled: true,
    },
    {
      id: 'sig-3',
      title: cmsConfig.principalDesignation || 'Head of Institution',
      name: cmsConfig.principalName || 'Head of Institution',
      designation: cmsConfig.principalDesignation || 'Principal',
      signatureImgUrl: '',
      enabled: true,
    },
  ];

  const [subTab, setSubTab] = useState<ExamSubTab>('announcements');
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const currentExam = exams.find((e) => e.id === selectedExamId) || exams[0];
  const [isDownloadingPreviewPdf, setIsDownloadingPreviewPdf] = useState(false);
  const previewSheetRef = useRef<HTMLDivElement | null>(null);

  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setSaveFeedback(msg);
    setTimeout(() => setSaveFeedback(null), 3500);
  };

  // --- SUB-TAB 2: QUERY-FIRST BULK ELECTIVE & 4TH SUBJECT REGISTRATION ---
  const [regYear, setRegYear] = useState<string>(defaultSessionYear);
  const [regClass, setRegClass] = useState<string>('');
  const [regGroup, setRegGroup] = useState<'All' | AcademicGroup>('All');
  const [regSection, setRegSection] = useState<string>('ALL');
  const [regGender, setRegGender] = useState<'All' | 'Male' | 'Female'>('All');
  const [regSearch, setRegSearch] = useState<string>('');
  const [bulkFourthSubId, setBulkFourthSubId] = useState<string>('');
  const [draftSelections, setDraftSelections] = useState<
    Record<string, { electiveSubjectIds: string[]; optionalFourthSubjectId: string }>
  >({});

  const getTodayDateStr = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // --- TAB 1: EXAM ANNOUNCEMENT, PUBLISH & QUERY-FIRST ROUTINE + INSPECTORS ---
  const [newExamTitle, setNewExamTitle] = useState('');
  const [newExamTerm, setNewExamTerm] = useState('Term 2 Final');
  const [newExamYear, setNewExamYear] = useState(defaultSessionYear);
  const [newExamEnableCT, setNewExamEnableCT] = useState(false);
  const [newExamCtMax, setNewExamCtMax] = useState(20);
  const [newExamWrittenRatio, setNewExamWrittenRatio] = useState(80);
  const [newExamGradingMode, setNewExamGradingMode] = useState<'gpa' | 'marks-only'>('gpa');
  const [newExamTargetClasses, setNewExamTargetClasses] = useState<string[]>([]);
  const [confirmDeleteExamId, setConfirmDeleteExamId] = useState<string | null>(null);
  const [scheduleInput, setScheduleInput] = useState(currentExam?.scheduledPublishAt || '');
  const [isFirstExamFormOpen, setIsFirstExamFormOpen] = useState(true);
  const [isAnnounceExamOpen, setIsAnnounceExamOpen] = useState(false);
  const [isActiveControlsOpen, setIsActiveControlsOpen] = useState(false);
  const [pullAttModalOpen, setPullAttModalOpen] = useState(false);
  const [pullAttTargetCustomId, setPullAttTargetCustomId] = useState('');
  const [pullAttFromDate, setPullAttFromDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-01-01`;
  });
  const [pullAttToDate, setPullAttToDate] = useState(getTodayDateStr);
  const [pullAttCountLate, setPullAttCountLate] = useState(true);
  const [pullAttCountLeave, setPullAttCountLeave] = useState(true);
  const [pullAttLoading, setPullAttLoading] = useState(false);
  const [pullAttSummary, setPullAttSummary] = useState<string | null>(null);
  const [isRoutineConsoleOpen, setIsRoutineConsoleOpen] = useState(false);
  const [isSubjectInclusionOpen, setIsSubjectInclusionOpen] = useState(true);
  const [isRoutineMatrixOpen, setIsRoutineMatrixOpen] = useState(true);

  // Admin Public Preview Modal State
  const [showPublicPreviewModal, setShowPublicPreviewModal] = useState(false);
  const [publicPreviewQuery, setPublicPreviewQuery] = useState('');
  const [publicPreviewClass, setPublicPreviewClass] = useState('');
  const [publicPreviewGroup, setPublicPreviewGroup] = useState('');
  const [publicPreviewSection, setPublicPreviewSection] = useState('');

  // Query-First Unified Routine & Paper Inspector State (empty Class by default)
  const [rYear, setRYear] = useState(defaultSessionYear);
  const [rDate, setRDate] = useState(getTodayDateStr);
  const [rTime, setRTime] = useState('09:00 AM - 12:00 PM');
  const [rClass, setRClass] = useState('');
  const [rGroup, setRGroup] = useState<'All' | AcademicGroup>('All');
  const [rSection, setRSection] = useState('Common');
  const rClassObj = rClass
    ? findAcademicClassForContext(
        academicClasses,
        rClass,
        rYear !== 'ALL' ? rYear : currentExam?.academicYear || defaultSessionYear,
        instituteRules
      )
    : undefined;
  const rClassGroups = getClassSelectableGroups(rClassObj);
  const effectiveRGroup: 'All' | AcademicGroup =
    rClassGroups.length > 0 && rGroup !== 'All' && rClassGroups.includes(rGroup) ? rGroup : 'All';
  const rClassSectionPool = rClassObj
    ? getEffectiveSectionsForClassGroup(
        rClassObj,
        effectiveRGroup === 'All' ? 'All' : effectiveRGroup
      ).filter((sec) => sec !== 'Common')
    : [];
  const rClassHasSections = Boolean(
    rClassObj && rClassObj.hasSections !== false && rClassSectionPool.length > 0
  );
  const effectiveRSection = rClassHasSections ? rSection : 'Common';
  const routineSubjectsForClass = sortSubjectsByOrder(
    rClass
      ? subjects.filter(
          (s) =>
            s.classLevel === rClass &&
            (effectiveRGroup === 'All' || subjectAppliesToGroup(s, effectiveRGroup)) &&
            !(currentExam?.excludedSubjectIds || []).includes(s.id)
        )
      : []
  );
  const [rSubjectId, setRSubjectId] = useState('');
  const effectiveRSubjectId = routineSubjectsForClass.some((s) => s.id === rSubjectId)
    ? rSubjectId
    : routineSubjectsForClass[0]?.id || '';
  const [rRoom, setRRoom] = useState('');
  const [rollRangeInput, setRollRangeInput] = useState('');
  const [rTeacherId, setRTeacherId] = useState(teachers[0]?.id || '');
  const [rDeadline, setRDeadline] = useState(getTodayDateStr);
  const [examinerDeadlineDrafts, setExaminerDeadlineDrafts] = useState<Record<string, string>>({});
  const [inlineUnassignedScopes, setInlineUnassignedScopes] = useState<
    Record<string, { group: AcademicGroup | 'All'; sectionName: string }>
  >({});
  const [extraExaminerDrafts, setExtraExaminerDrafts] = useState<
    Record<string, Array<{ tempId: string; group: AcademicGroup | 'All'; sectionName: string; deadline: string }>>
  >({});
  const [editingRoutineItem, setEditingRoutineItem] = useState<ExamRoutineItem | null>(null);
  const [editingRoutineOriginalSlot, setEditingRoutineOriginalSlot] = useState<{
    className: string;
    sectionName: string;
    group?: AcademicGroup | 'All';
    subjectId: string;
  } | null>(null);
  const [editingRoutineGroup, setEditingRoutineGroup] = useState<'All' | AcademicGroup>('All');

  // --- SUB-TAB 3: QUERY-FIRST MARK ENTRY & EXCEL IMPORT ---
  const examTargetedClasses =
    currentExam?.targetClasses && currentExam.targetClasses.length > 0
      ? visibleClasses.filter((c) => currentExam.targetClasses!.includes(c.name))
      : visibleClasses;
  const markEntryClasses = examTargetedClasses.length > 0 ? examTargetedClasses : visibleClasses;
  const [markYear, setMarkYear] = useState<string>(defaultSessionYear);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const effectiveMarkClass =
    selectedClass && markEntryClasses.some((c) => c.name === selectedClass) ? selectedClass : '';
  const [selectedMarkGroup, setSelectedMarkGroup] = useState<'All' | AcademicGroup>('All');
  const markClassObj = effectiveMarkClass
    ? findAcademicClassForContext(
        academicClasses,
        effectiveMarkClass,
        markYear !== 'ALL' ? markYear : currentExam?.academicYear || defaultSessionYear,
        instituteRules
      )
    : undefined;
  const markEntryGroups = getClassSelectableGroups(markClassObj);
  const effectiveMarkGroup: 'All' | AcademicGroup =
    selectedMarkGroup !== 'All' && markEntryGroups.includes(selectedMarkGroup)
      ? selectedMarkGroup
      : 'All';
  const markEntrySections = markClassObj
    ? getEffectiveSectionsForClassGroup(markClassObj, effectiveMarkGroup)
    : [];
  const [selectedSection, setSelectedSection] = useState<string>('');
  const effectiveMarkSection = !effectiveMarkClass
    ? ''
    : isSingleBatchCohort(markEntrySections)
    ? markEntrySections[0] || 'Common'
    : selectedSection === 'ALL' || markEntrySections.includes(selectedSection)
    ? selectedSection
    : '';

  const classSubjectsForMarkEntry = sortSubjectsByOrder(
    effectiveMarkClass
      ? subjects.filter(
          (s) =>
            s.classLevel === effectiveMarkClass &&
            (effectiveMarkGroup === 'All' || subjectAppliesToGroup(s, effectiveMarkGroup)) &&
            !(currentExam?.excludedSubjectIds || []).includes(s.id)
        )
      : []
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const currentSubject =
    effectiveMarkClass && selectedSubjectId
      ? classSubjectsForMarkEntry.find((s) => s.id === selectedSubjectId)
      : undefined;
  const [localMarks, setLocalMarks] = useState<
    Record<
      string,
      {
        cq: number | '';
        mcq: number | '';
        practical: number | '';
        ct?: number | '';
        customMarks?: Record<string, number | ''>;
        isAbsent?: boolean;
      }
    >
  >({});

  // Excel Bulk Mark Import Modal State
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelFileName, setExcelFileName] = useState('');
  const [excelPreviewRows, setExcelPreviewRows] = useState<ExcelMarkPreviewRow[]>([]);

  // --- SUB-TAB 4: QUERY-FIRST TABULATION, WITH/WITHOUT GPA & 6 REPORTS ---
  const [tabYear, setTabYear] = useState<string>(defaultSessionYear);
  const [tabClass, setTabClass] = useState<string>('');
  const [tabGroup, setTabGroup] = useState<'ALL' | AcademicGroup>('ALL');
  const [tabSection, setTabSection] = useState<string>('ALL');
  const [tabGradingOverride, setTabGradingOverride] = useState<'exam-default' | 'gpa' | 'marks-only'>('exam-default');
  const [tabReportView, setTabReportView] = useState<'tr-sheet' | ExamReportViewId>('tr-sheet');
  const [joinedMode, setJoinedMode] = useState<'single' | 'subject-average' | 'term-average'>('single');
  const [selectedJoinedExamIds, setSelectedJoinedExamIds] = useState<string[]>(() =>
    exams.map((e) => e.id)
  );

  // --- SUB-TAB 5: STATIONERY & SIGNATORIES ---
  const [stationeryMode, setStationeryMode] = useState<'full-design' | 'pre-printed-overlay'>(
    currentExam?.stationeryMode || 'full-design'
  );
  const [customBgUrl, setCustomBgUrl] = useState(currentExam?.marksheetBgUrl || '');
  const [signatories, setSignatories] = useState(currentExam?.signatories || []);

  // --- ACTIVE EXAM ASSESSMENT, TARGET CLASSES & GRADING MODE ---
  const [activeExamEnableCT, setActiveExamEnableCT] = useState(currentExam?.enableCT ?? false);
  const [activeExamCtMax, setActiveExamCtMax] = useState(currentExam?.ctMaxMarks ?? 20);
  const [activeExamWrittenRatio, setActiveExamWrittenRatio] = useState(currentExam?.writtenRatioPercent ?? 80);
  const [activeExamGradingMode, setActiveExamGradingMode] = useState<'gpa' | 'marks-only'>(
    currentExam?.gradingMode || 'gpa'
  );
  const [activeExamTargetClasses, setActiveExamTargetClasses] = useState<string[]>(
    currentExam?.targetClasses ?? []
  );

  // --- LEGAL / A3 TABULATION (TR) PRINT CONTROLS ---
  const [showPrintableTrSheet, setShowPrintableTrSheet] = useState(false);
  const [trPaperSize, setTrPaperSize] = useState<'legal' | 'a3' | 'a4'>('legal');

  // --- SUB-TAB 6: MARKSHEET PREVIEW ---
  const [previewStudentId, setPreviewStudentId] = useState(students[0]?.id || '');
  const [previewQr, setPreviewQr] = useState('');

  const handleCreateExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExamTitle.trim()) return;
    const baseSignatories =
      currentExam?.signatories && currentExam.signatories.length > 0
        ? currentExam.signatories
        : defaultSignatories;
    const created = createExam({
      title: newExamTitle.trim(),
      academicYear: newExamYear.trim() || activeSessionYear,
      term: newExamTerm.trim() || 'Term Examination',
      enableCT: newExamEnableCT,
      ctMaxMarks: newExamEnableCT ? newExamCtMax : undefined,
      writtenRatioPercent: newExamEnableCT ? newExamWrittenRatio : undefined,
      gradingMode: newExamGradingMode,
      targetClasses: newExamTargetClasses.length > 0 ? newExamTargetClasses : undefined,
      stationeryMode: 'full-design',
      marksheetBgUrl: '',
      signatories: baseSignatories,
      status: 'MarksEntry',
      examRoutine: [],
    });
    setSelectedExamId(created.id);
    setStationeryMode(created.stationeryMode);
    setCustomBgUrl(created.marksheetBgUrl || '');
    setSignatories(created.signatories);
    setScheduleInput(created.scheduledPublishAt || '');
    setActiveExamEnableCT(Boolean(created.enableCT));
    setActiveExamCtMax(created.ctMaxMarks ?? 20);
    setActiveExamWrittenRatio(created.writtenRatioPercent ?? 80);
    setActiveExamGradingMode(created.gradingMode || 'gpa');
    setActiveExamTargetClasses(created.targetClasses ?? []);
    setSelectedJoinedExamIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
    setNewExamTitle('');
    setNewExamTargetClasses([]);
    showToast(`Announced new examination: "${created.title}".`);
  };

  if (!currentExam) {
    return (
      <div className="flex flex-col w-full space-y-6">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div>
            <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-container font-semibold">
              NCTB Examination Engine &amp; Publication Console
            </span>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
              Examinations, Routine, Tabulation &amp; Official Marksheets
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
              Create your first examination to unlock Exam Routine scheduling, Paper Examiner assignment, Mark Entry, TR Sheets, and A4 Transcripts.
            </p>
          </div>
        </div>

        {saveFeedback && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">check_circle</span>
            <span>{saveFeedback}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateExam}
            className="lg:col-span-7 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4 text-xs shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/20 pb-3">
              <button
                type="button"
                aria-expanded={isFirstExamFormOpen}
                onClick={() => setIsFirstExamFormOpen((prev) => !prev)}
                className="flex items-center gap-2 text-left cursor-pointer group"
              >
                <ChevronDown
                  className={`w-4 h-4 text-on-surface-variant transition-transform duration-200 ${
                    isFirstExamFormOpen ? 'rotate-0' : '-rotate-90'
                  }`}
                />
                <div>
                  <h2 className="text-base font-bold text-on-surface group-hover:text-primary-container transition-colors">
                    Announce First Examination
                  </h2>
                  <p className="text-[11px] text-on-surface-variant">
                    Configure exam title, academic session, target classes, and optional Class Test (CT) marks.
                  </p>
                </div>
              </button>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Half-Yearly', term: 'Half-Yearly Examination' },
                  { label: 'Annual Exam', term: 'Annual Examination' },
                  { label: 'Test Exam', term: 'Test / Pre-Board Examination' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setIsFirstExamFormOpen(true);
                      setNewExamTerm(preset.label);
                      setNewExamTitle(`Academic Session ${newExamYear} • ${preset.term}`);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-[11px] font-semibold text-primary-container cursor-pointer"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {isFirstExamFormOpen && (
              <>

            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">
                Examination Title *
              </label>
              <input
                type="text"
                required
                placeholder={`e.g. Academic Session ${newExamYear} • Half-Yearly Examination`}
                value={newExamTitle}
                onChange={(e) => setNewExamTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Term Name *</label>
                <input
                  type="text"
                  required
                  value={newExamTerm}
                  onChange={(e) => setNewExamTerm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Academic Year *</label>
                <select
                  required
                  value={newExamYear}
                  onChange={(e) => setNewExamYear(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
                >
                  {instituteSessions.map((sess) => (
                    <option key={sess.year} value={sess.year}>
                      {sess.year}
                      {sess.isCurrent ? ' (Active)' : sess.status === 'upcoming' ? ' (Upcoming)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {visibleClasses.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-on-surface-variant">
                    Target Classes (Leave all unchecked for All Classes)
                  </label>
                  {newExamTargetClasses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setNewExamTargetClasses([])}
                      className="text-[11px] font-semibold text-primary-container hover:underline cursor-pointer"
                    >
                      Reset to All Classes
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {visibleClasses.map((cls) => {
                    const checked = newExamTargetClasses.includes(cls.name);
                    return (
                      <label
                        key={cls.id}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border cursor-pointer font-semibold transition-colors ${
                          checked
                            ? 'bg-primary-container text-on-primary border-primary-container'
                            : 'bg-surface-container-low border-outline-variant/30 text-on-surface'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewExamTargetClasses([...newExamTargetClasses, cls.name]);
                            } else {
                              setNewExamTargetClasses(newExamTargetClasses.filter((c) => c !== cls.name));
                            }
                          }}
                        />
                        <span>{cls.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-on-surface flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newExamEnableCT}
                    onChange={(e) => setNewExamEnableCT(e.target.checked)}
                    className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
                  />
                  <span>Include Class Test (CT) Marks</span>
                </label>
                <span className="text-[10px] font-mono text-on-surface-variant">
                  {newExamEnableCT ? 'Optional CT Active' : 'CT Hidden Everywhere'}
                </span>
              </div>
              {newExamEnableCT && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline-variant/15">
                  <div>
                    <label className="block text-[10px] text-on-surface-variant font-medium">CT Max Marks</label>
                    <input
                      type="number"
                      min={5}
                      max={50}
                      value={newExamCtMax}
                      onChange={(e) => setNewExamCtMax(parseInt(e.target.value, 10) || 20)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-on-surface-variant font-medium">Written Weight %</label>
                    <input
                      type="number"
                      min={50}
                      max={100}
                      value={newExamWrittenRatio}
                      onChange={(e) => setNewExamWrittenRatio(parseInt(e.target.value, 10) || 80)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 space-y-1.5">
              <label className="block font-semibold text-on-surface-variant">
                Default Result Calculation Mode
              </label>
              <select
                value={newExamGradingMode}
                onChange={(e) => setNewExamGradingMode(e.target.value as 'gpa' | 'marks-only')}
                className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/30 font-semibold text-on-surface"
              >
                <option value="gpa">With GPA (NCTB 5.00 Grade &amp; Merit Rank)</option>
                <option value="marks-only">Without GPA (Marks-Only · Total, % &amp; Rank)</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">add_circle</span>
              <span>Announce Examination &amp; Open Console</span>
            </button>
              </>
            )}
          </form>

          <div className="lg:col-span-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-on-surface border-b border-outline-variant/20 pb-2.5">
              NCTB Examination Workflow
            </h3>
            <ol className="space-y-3 text-on-surface-variant">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-primary-container text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
                <span><strong className="text-on-surface">Announce Exam:</strong> Set term name, year, target classes, and optional Class Test (CT) policy.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-surface-container text-on-surface text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
                <span><strong className="text-on-surface">Routine &amp; Paper Inspectors:</strong> Schedule exam dates/rooms and assign subject examiners for Teacher Portal mark entry.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-surface-container text-on-surface text-[11px] font-bold flex items-center justify-center shrink-0">3</span>
                <span><strong className="text-on-surface">Bulk 4th Subject &amp; Marks:</strong> Allocate group/optional 4th subjects and enter CQ, MCQ, Practical, or Absent (AB).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-surface-container text-on-surface text-[11px] font-bold flex items-center justify-center shrink-0">4</span>
                <span><strong className="text-on-surface">TR Sheet &amp; Marksheet:</strong> Review NCTB Merit Ranking, Joined Term Averages, Legal/A3 TR Sheet, and A4 QR Transcripts.</span>
              </li>
            </ol>
          </div>
        </div>
      </div>
    );
  }

  const assignedTeacher = currentSubject
    ? getStudentEffectiveExaminer(
        currentExam,
        teachers,
        effectiveMarkClass,
        effectiveMarkSection,
        currentSubject.id,
        effectiveMarkGroup
      )
    : undefined;

  const eligibleStudents = currentSubject
    ? students.filter((s) => {
        if (s.className !== effectiveMarkClass) return false;
        if (markYear && markYear !== 'ALL' && s.batchCycle && s.batchCycle !== markYear) {
          return false;
        }
        if (
          effectiveMarkSection &&
          effectiveMarkSection !== 'ALL' &&
          effectiveMarkSection !== 'Common' &&
          s.sectionName !== effectiveMarkSection
        ) {
          return false;
        }
        if (
          effectiveMarkGroup !== 'All' &&
          effectiveMarkGroup !== 'General' &&
          s.group !== effectiveMarkGroup
        ) {
          return false;
        }
        const hasExistingMark = markEntries.some(
          (m) =>
            m.examId === currentExam.id &&
            m.studentId === s.id &&
            m.subjectId === currentSubject.id
        );
        return subjectAppliesToStudent(currentSubject, s, { hasExistingMark });
      })
    : [];

  const scopeKey = (studentId: string) =>
    `${currentExam.id}:${currentSubject?.id || 'none'}:${studentId}`;

  const isRosterLocked = currentSubject
    ? markEntries.some(
        (m) =>
          m.examId === currentExam.id &&
          m.subjectId === currentSubject.id &&
          eligibleStudents.some((s) => s.id === m.studentId) &&
          m.isLocked
      )
    : false;

  const getExistingMark = (studentId: string) => {
    if (!currentSubject) return undefined;
    return markEntries.find(
      (m) =>
        m.examId === currentExam.id &&
        m.studentId === studentId &&
        m.subjectId === currentSubject.id
    );
  };

  const cqActive = currentSubject ? isSubjectComponentEnabled(currentSubject.components.cq) : false;
  const mcqActive = currentSubject ? isSubjectComponentEnabled(currentSubject.components.mcq) : false;
  const pracActive = currentSubject
    ? isSubjectComponentEnabled(currentSubject.components.practical)
    : false;
  const ctConfig = currentSubject ? resolveSubjectCTConfig(currentSubject, currentExam) : null;
  const ctActive = Boolean(ctConfig?.enabled);
  const activeCustomHeads = currentSubject
    ? getActiveSubjectCustomComponents(currentSubject)
    : [];
  const attendanceCustomHead = activeCustomHeads.find((c) => /attend/i.test(c.label));
  const markEntryHasConversion = Boolean(
    currentSubject &&
      ((cqActive && getEffectiveConversionPercent(currentSubject.components.cq.conversionPercent) < 100) ||
        (mcqActive && getEffectiveConversionPercent(currentSubject.components.mcq.conversionPercent) < 100) ||
        (pracActive && getEffectiveConversionPercent(currentSubject.components.practical.conversionPercent) < 100) ||
        (ctConfig?.mode === 'legacy-exam' && ctConfig.writtenRatioPercent < 100))
  );

  const getStudentMarkState = (studentId: string) => {
    const key = scopeKey(studentId);
    const existing = getExistingMark(studentId);
    const cached = localMarks[key];
    if (cached) {
      const hasCustomTyped = activeCustomHeads.some(
        (c) => cached.customMarks?.[c.id] !== undefined && cached.customMarks[c.id] !== ''
      );
      const hasAnyTyped =
        Boolean(cached.isAbsent) ||
        (cqActive && cached.cq !== '') ||
        (mcqActive && cached.mcq !== '') ||
        (pracActive && cached.practical !== '') ||
        (ctActive && cached.ct !== undefined && cached.ct !== '') ||
        hasCustomTyped;

      const customNums: Record<string, number> = {};
      for (const c of activeCustomHeads) {
        const val = cached.customMarks?.[c.id];
        customNums[c.id] = typeof val === 'number' ? val : 0;
      }

      return {
        draft: cached,
        isPending: !existing && !hasAnyTyped,
        evalNums: {
          cq: cqActive && typeof cached.cq === 'number' ? cached.cq : 0,
          mcq: mcqActive && typeof cached.mcq === 'number' ? cached.mcq : 0,
          practical: pracActive && typeof cached.practical === 'number' ? cached.practical : 0,
          ct: ctActive && typeof cached.ct === 'number' ? cached.ct : 0,
          customMarks: customNums,
          isAbsent: Boolean(cached.isAbsent),
        },
        existing,
      };
    }
    if (existing) {
      const customDraft: Record<string, number | ''> = {};
      const customNums: Record<string, number> = {};
      for (const c of activeCustomHeads) {
        const val = existing.customMarks?.[c.id];
        customDraft[c.id] = typeof val === 'number' ? val : '';
        customNums[c.id] = typeof val === 'number' ? val : 0;
      }
      return {
        draft: {
          cq: cqActive ? existing.cqMarks : ('' as const),
          mcq: mcqActive ? existing.mcqMarks : ('' as const),
          practical: pracActive ? existing.practicalMarks : ('' as const),
          ct: ctActive ? existing.ctMarks ?? 0 : undefined,
          customMarks: customDraft,
          isAbsent: Boolean(existing.isAbsent),
        },
        isPending: false,
        evalNums: {
          cq: cqActive ? existing.cqMarks : 0,
          mcq: mcqActive ? existing.mcqMarks : 0,
          practical: pracActive ? existing.practicalMarks : 0,
          ct: ctActive ? existing.ctMarks ?? 0 : 0,
          customMarks: customNums,
          isAbsent: Boolean(existing.isAbsent),
        },
        existing,
      };
    }
    return {
      draft: {
        cq: '' as const,
        mcq: '' as const,
        practical: '' as const,
        ct: ctActive ? ('' as const) : undefined,
        customMarks: {} as Record<string, number | ''>,
        isAbsent: false,
      },
      isPending: true,
      evalNums: { cq: 0, mcq: 0, practical: 0, ct: 0, customMarks: {}, isAbsent: false },
      existing: undefined,
    };
  };

  const handleScoreChange = (
    studentId: string,
    field: 'cq' | 'mcq' | 'practical' | 'ct',
    rawVal: string
  ) => {
    if (!currentSubject || isRosterLocked) return;
    const maxMarks =
      field === 'ct'
        ? ctConfig?.fullMarks || 20
        : currentSubject.components[field].fullMarks;
    const { draft } = getStudentMarkState(studentId);
    let nextFieldVal: number | '' = '';
    if (rawVal.trim() !== '') {
      const parsed = parseInt(rawVal, 10);
      nextFieldVal = Number.isNaN(parsed) ? '' : Math.min(maxMarks, Math.max(0, parsed));
    }
    setLocalMarks((prev) => ({
      ...prev,
      [scopeKey(studentId)]: {
        ...draft,
        [field]: nextFieldVal,
      },
    }));
  };

  const handleCustomScoreChange = (
    studentId: string,
    customId: string,
    maxMarks: number,
    rawVal: string
  ) => {
    if (!currentSubject || isRosterLocked) return;
    const { draft } = getStudentMarkState(studentId);
    let nextFieldVal: number | '' = '';
    if (rawVal.trim() !== '') {
      const parsed = parseFloat(rawVal);
      nextFieldVal = Number.isNaN(parsed)
        ? ''
        : Math.min(maxMarks, Math.max(0, Math.round(parsed * 100) / 100));
    }
    setLocalMarks((prev) => ({
      ...prev,
      [scopeKey(studentId)]: {
        ...draft,
        customMarks: {
          ...(draft.customMarks || {}),
          [customId]: nextFieldVal,
        },
      },
    }));
  };

  const handleOpenPullAttendanceModal = () => {
    const defaultHead = attendanceCustomHead || activeCustomHeads[0];
    setPullAttTargetCustomId(defaultHead?.id || '');
    setPullAttSummary(null);
    setPullAttModalOpen(true);
  };

  const handleRunPullAttendance = async () => {
    if (!currentSubject || !effectiveMarkClass || !pullAttTargetCustomId || isRosterLocked) return;
    const targetHead = activeCustomHeads.find((c) => c.id === pullAttTargetCustomId);
    if (!targetHead) return;
    setPullAttLoading(true);
    setPullAttSummary(null);
    try {
      const res = await fetch('/api/exams/attendance-marks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: currentExam.id,
          subjectId: currentSubject.id,
          className: effectiveMarkClass,
          sectionName: effectiveMarkSection,
          group: effectiveMarkGroup,
          fromDate: pullAttFromDate,
          toDate: pullAttToDate,
          maxMarks: targetHead.fullMarks,
          countLateAsPresent: pullAttCountLate,
          countLeaveAsPresent: pullAttCountLeave,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setPullAttSummary(json?.error || 'Could not calculate attendance marks.');
        return;
      }
      const marksMap = (json.marksByStudentId || {}) as Record<
        string,
        { suggestedMark: number; rawMark: number; presentDays: number; workingDays: number }
      >;
      const updates: typeof localMarks = {};
      let filledCount = 0;
      let missingInRoster = 0;
      for (const stu of eligibleStudents) {
        const info = marksMap[stu.id];
        if (!info) {
          missingInRoster++;
          continue;
        }
        const st = getStudentMarkState(stu.id);
        updates[scopeKey(stu.id)] = {
          ...st.draft,
          customMarks: {
            ...(st.draft.customMarks || {}),
            [targetHead.id]: info.suggestedMark,
          },
        };
        filledCount++;
      }
      setLocalMarks((prev) => ({ ...prev, ...updates }));
      const msg = `Filled "${targetHead.label}" draft marks for ${filledCount} student(s) (${json.totalWorkingDays || 0} working day(s))${missingInRoster > 0 ? ` · ${missingInRoster} without attendance records` : ''}. Review and click Save Entered Marks.`;
      setPullAttSummary(msg);
      showToast(msg);
    } catch {
      setPullAttSummary('Network error while pulling attendance marks.');
    } finally {
      setPullAttLoading(false);
    }
  };

  const handleToggleAbsent = (studentId: string, isAbsent: boolean) => {
    if (!currentSubject || isRosterLocked) return;
    const { draft } = getStudentMarkState(studentId);
    setLocalMarks((prev) => ({
      ...prev,
      [scopeKey(studentId)]: {
        ...draft,
        isAbsent,
      },
    }));
  };

  const handleMarkPendingAbsent = () => {
    if (!currentSubject || isRosterLocked) return;
    let marked = 0;
    const updates: typeof localMarks = {};
    for (const stu of eligibleStudents) {
      const st = getStudentMarkState(stu.id);
      if (st.isPending) {
        updates[scopeKey(stu.id)] = { ...st.draft, isAbsent: true };
        marked++;
      }
    }
    if (marked === 0) {
      showToast('No pending students left in this roster.');
      return;
    }
    setLocalMarks((prev) => ({ ...prev, ...updates }));
    showToast(`Marked ${marked} pending candidate(s) as Absent (AB). Click Save Marks to commit.`);
  };

  const handleMarkKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    col: string
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = document.querySelector<HTMLInputElement>(
        `input[data-mark-cell="admin-${col}-${rowIdx + 1}"]`
      );
      if (target) {
        target.focus();
        target.select();
      }
    }
  };

  const handleSaveCurrentMarks = () => {
    if (!currentSubject || isRosterLocked) return;
    const entriesToSave: Partial<MarkEntry>[] = [];
    for (const stu of eligibleStudents) {
      const st = getStudentMarkState(stu.id);
      if (st.isPending) continue;
      const isFourth = stu.optionalFourthSubjectId === currentSubject.id;
      const evalRes = evaluateSubjectResult(currentSubject, st.evalNums, isFourth, currentExam);
      entriesToSave.push({
        examId: currentExam.id,
        studentId: stu.id,
        subjectId: currentSubject.id,
        isAbsent: st.evalNums.isAbsent,
        ctMarks: st.evalNums.isAbsent || !ctActive ? 0 : st.evalNums.ct,
        cqMarks: st.evalNums.isAbsent || !cqActive ? 0 : st.evalNums.cq,
        mcqMarks: st.evalNums.isAbsent || !mcqActive ? 0 : st.evalNums.mcq,
        practicalMarks: st.evalNums.isAbsent || !pracActive ? 0 : st.evalNums.practical,
        customMarks: st.evalNums.isAbsent ? {} : st.evalNums.customMarks,
        totalMarks: evalRes.total,
        gradePoint: evalRes.gradePoint,
        letterGrade: evalRes.letterGrade,
        isPassed: evalRes.isPassed,
        isOptionalFourth: isFourth,
      });
    }

    if (entriesToSave.length === 0) {
      showToast('No entered scores or AB flags to save yet. Type marks or mark AB first.');
      return;
    }

    saveMarkEntries(entriesToSave);
    showToast(`Saved ${entriesToSave.length} mark entry record(s) to examination ledger.`);
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentSubject || !effectiveMarkClass) return;
    try {
      const parsed = await parseAndValidateSubjectMarksExcel({
        file,
        exam: currentExam,
        subject: currentSubject,
        eligibleStudents,
        existingMarks: markEntries,
      });
      setExcelFileName(file.name);
      setExcelPreviewRows(parsed);
      setExcelModalOpen(true);
    } catch {
      showToast('Could not read Excel/CSV file. Please ensure it matches the downloaded Marks template.');
    }
  };

  const handleConfirmExcelImport = (readyRows: ExcelMarkPreviewRow[]) => {
    if (!currentSubject || isRosterLocked) return;
    const entries: Partial<MarkEntry>[] = [];
    const nextLocal = { ...localMarks };
    for (const row of readyRows) {
      if (!row.studentId) continue;
      const stu = eligibleStudents.find((s) => s.id === row.studentId);
      if (!stu) continue;
      const isFourth = stu.optionalFourthSubjectId === currentSubject.id;
      const evalNums = {
        ct: ctActive ? row.ct : 0,
        cq: cqActive ? row.cq : 0,
        mcq: mcqActive ? row.mcq : 0,
        practical: pracActive ? row.practical : 0,
        customMarks: row.customMarks,
        isAbsent: row.isAbsent,
      };
      const evalRes = evaluateSubjectResult(currentSubject, evalNums, isFourth, currentExam);
      entries.push({
        examId: currentExam.id,
        studentId: stu.id,
        subjectId: currentSubject.id,
        isAbsent: row.isAbsent,
        ctMarks: row.isAbsent || !ctActive ? 0 : row.ct,
        cqMarks: row.isAbsent || !cqActive ? 0 : row.cq,
        mcqMarks: row.isAbsent || !mcqActive ? 0 : row.mcq,
        practicalMarks: row.isAbsent || !pracActive ? 0 : row.practical,
        customMarks: row.isAbsent ? {} : row.customMarks,
        totalMarks: evalRes.total,
        gradePoint: evalRes.gradePoint,
        letterGrade: evalRes.letterGrade,
        isPassed: evalRes.isPassed,
        isOptionalFourth: isFourth,
      });
      delete nextLocal[scopeKey(stu.id)];
    }
    if (entries.length > 0) {
      saveMarkEntries(entries);
      setLocalMarks(nextLocal);
      showToast(`Imported & saved ${entries.length} score(s) from "${excelFileName}".`);
    }
    setExcelModalOpen(false);
  };

  const handleLockCurrentRoster = () => {
    if (!currentSubject) return;
    const hasEntered = eligibleStudents.some((s) => !getStudentMarkState(s.id).isPending);
    if (hasEntered) {
      handleSaveCurrentMarks();
    }
    lockExamRoster(currentExam.id, currentSubject.id);
    showToast('Roster locked! Scores verified and archived.');
  };

  const handleUnlockCurrentRoster = () => {
    if (!currentSubject) return;
    unlockExamRoster(currentExam.id, currentSubject.id);
    showToast('Roster unlocked. Examination marks can now be edited.');
  };

  const handleAddRoutineItem = (e: React.FormEvent) => {
    e.preventDefault();
    const sub = routineSubjectsForClass.find((s) => s.id === effectiveRSubjectId);
    if (!sub) {
      showToast(`No subjects configured for ${rClass}. Add subjects in Institute → Class-Wise Subjects first.`);
      return;
    }
    const resolvedSlotGroup: AcademicGroup =
      rClassGroups.length === 0
        ? 'General'
        : effectiveRGroup !== 'All'
        ? effectiveRGroup
        : sub.group || 'General';
    const resolvedSlotSection = rClassHasSections ? effectiveRSection : 'Common';
    const item: ExamRoutineItem = {
      id: `er-${sub.code}-${(currentExam.examRoutine || []).length + 1}`,
      date: rDate,
      time: rTime,
      subjectId: sub.id,
      subjectName: sub.name,
      className: rClass,
      group: resolvedSlotGroup,
      sectionName: resolvedSlotSection,
      room: rRoom.trim(),
      inspectorTeacherId: rTeacherId,
      entryDeadline: rDeadline,
    };
    updateExam(currentExam.id, {
      examRoutine: [...(currentExam.examRoutine || []), item],
    });
    setExaminerAssignment({
      examId: currentExam.id,
      className: rClass,
      sectionName: resolvedSlotSection,
      group: rClassGroups.length > 0 && effectiveRGroup !== 'All' ? effectiveRGroup : 'All',
      subjectId: sub.id,
      teacherId: rTeacherId,
      deadline: rDeadline,
    });
    const scopeSummary = rClassHasSections
      ? `${rClass} · ${resolvedSlotSection === 'Common' ? 'All Sec' : `Sec ${resolvedSlotSection}`}`
      : `${rClass} · ${resolvedSlotGroup}`;
    showToast(`Added ${sub.name} (${scopeSummary}) to routine & auto-assigned examiner.`);
  };

  const handleRemoveRoutineItem = (itemId: string) => {
    updateExam(currentExam.id, {
      examRoutine: (currentExam.examRoutine || []).filter((r) => r.id !== itemId),
    });
  };

  const handleSaveEditedRoutineItem = () => {
    if (!editingRoutineItem) return;
    updateExamRoutineItem({
      examId: currentExam.id,
      routineItem: editingRoutineItem,
      previousSlot: editingRoutineOriginalSlot || undefined,
      syncExaminerAssignment: true,
    });
    setEditingRoutineItem(null);
    setEditingRoutineOriginalSlot(null);
    showToast(`Updated routine & examiner assignment for ${editingRoutineItem.subjectName}.`);
  };

  const handleSaveTabulationSnapshot = () => {
    if (rankedExamResults.length === 0) {
      showToast('No candidates with sent marks in tabulation to save.');
      return;
    }
    const enrichedRecords = rankedExamResults.map((rec) => {
      const meta = currentExam.studentMarksheetMeta?.[rec.studentId];
      return {
        ...rec,
        attendanceTotalDays: meta?.workingDays ?? rec.attendanceTotalDays,
        attendancePresent: meta?.daysPresent ?? rec.attendancePresent,
        conductGrade: meta?.conduct ?? rec.conductGrade,
        teacherRemarks: meta?.teacherRemark ?? rec.teacherRemarks,
      };
    });
    const snapshotPassedCount = enrichedRecords.filter((r) => r.isPassed).length;
    const snapshotAPlusCount = enrichedRecords.filter((r) => r.finalLetterGrade === 'A+').length;

    const snapshot: SavedTabulationRecord = {
      savedAt: new Date().toISOString(),
      savedBy: cmsConfig.principalName || 'Exam Controller',
      academicYear: currentExam.academicYear,
      term: currentExam.term,
      records: enrichedRecords,
      summary: {
        totalCandidates: enrichedRecords.length,
        passedCount: snapshotPassedCount,
        failedCount: enrichedRecords.length - snapshotPassedCount,
        aPlusCount: snapshotAPlusCount,
      },
    };
    saveExamTabulation({ examId: currentExam.id, savedTabulation: snapshot });
    showToast(
      `Official Tabulation Snapshot saved (${enrichedRecords.length} ranked candidates). Results will publish strictly from this snapshot.`
    );
  };

  const handlePublishExamNow = () => {
    if (!currentExam.savedTabulation || currentExam.savedTabulation.records.length === 0) {
      showToast('Please Save the Official Tabulation Snapshot first before publishing results.');
      return;
    }
    updateExam(currentExam.id, {
      status: 'Published',
      publishedAt: new Date().toISOString(),
    });
    updateCMSConfig({ isResultsPublished: true });
    showToast(`"${currentExam.title}" is now Published live from the saved official tabulation.`);
  };

  const handleUnpublishExamNow = () => {
    unpublishExam(currentExam.id);
    showToast(
      `"${currentExam.title}" has been unpublished to Draft and withdrawn from the Public Results Portal.`
    );
  };

  const handleSchedulePublish = () => {
    if (!scheduleInput) return;
    updateExam(currentExam.id, {
      scheduledPublishAt: scheduleInput,
    });
    showToast(`Publication scheduled for ${scheduleInput.replace('T', ' ')}.`);
  };

  const handleSaveActiveExamAssessment = () => {
    updateExam(currentExam.id, {
      enableCT: activeExamEnableCT,
      ctMaxMarks: activeExamCtMax,
      writtenRatioPercent: activeExamWrittenRatio,
      gradingMode: activeExamGradingMode,
      targetClasses: activeExamTargetClasses.length > 0 ? activeExamTargetClasses : undefined,
    });
    showToast(
      `Saved "${currentExam.title}": ${
        activeExamGradingMode === 'marks-only' ? 'Without GPA (Marks-Only)' : 'With GPA'
      }, CT ${activeExamEnableCT ? 'ENABLED' : 'DISABLED'}.`
    );
  };

  // Tabulation & Joined Calculation (Query-First!)
  const tabClassOptions = joinedMode === 'single' ? markEntryClasses : visibleClasses;
  const effectiveTabClass =
    tabClass === 'ALL'
      ? 'ALL'
      : tabClass && tabClassOptions.some((c) => c.name === tabClass)
      ? tabClass
      : '';
  const isTabQueried = Boolean(effectiveTabClass);
  const tabClassObj =
    !effectiveTabClass || effectiveTabClass === 'ALL'
      ? undefined
      : findAcademicClassForContext(
          academicClasses,
          effectiveTabClass,
          tabYear !== 'ALL' ? tabYear : currentExam?.academicYear || defaultSessionYear,
          instituteRules
        );
  const tabClassGroups = getClassSelectableGroups(tabClassObj);
  const effectiveTabGroup: 'ALL' | AcademicGroup =
    !effectiveTabClass || effectiveTabClass === 'ALL' || tabGroup === 'ALL' || tabClassGroups.includes(tabGroup)
      ? tabGroup
      : 'ALL';
  const tabSections = tabClassObj
    ? getEffectiveSectionsForClassGroup(
        tabClassObj,
        effectiveTabGroup === 'ALL' ? 'All' : effectiveTabGroup
      )
    : [];
  const effectiveTabSection =
    tabSection === 'ALL' || tabSections.includes(tabSection) ? tabSection : 'ALL';

  const effectiveTabGradingMode: 'gpa' | 'marks-only' =
    tabGradingOverride === 'exam-default'
      ? resolveExamGradingMode(
          currentExam,
          effectiveTabClass && effectiveTabClass !== 'ALL' ? effectiveTabClass : undefined
        )
      : tabGradingOverride;
  const isTabMarksOnly = effectiveTabGradingMode === 'marks-only';

  const selectedJoinedExams = exams.filter((e) => selectedJoinedExamIds.includes(e.id));

  // Tabulation marks filter: only include marks that have been explicitly sent to Tabulation!
  const sentExamMarks = markEntries.filter(
    (m) => m.examId === currentExam.id && m.isSentToTabulation
  );
  const sentJoinedMarks = markEntries.filter(
    (m) =>
      selectedJoinedExams.some((ex) => ex.id === m.examId) &&
      m.isSentToTabulation
  );
  const sentStudentIds = new Set(sentExamMarks.map((m) => m.studentId));
  const sentJoinedStudentIds = new Set(sentJoinedMarks.map((m) => m.studentId));
  const hasAnySentMarks =
    joinedMode === 'single' ? sentExamMarks.length > 0 : sentJoinedMarks.length > 0;

  const isSnapshotStale = Boolean(
    currentExam.savedTabulation &&
      (sentExamMarks.some(
        (m) => m.sentToTabulationAt && m.sentToTabulationAt > currentExam.savedTabulation!.savedAt
      ) ||
        sentStudentIds.size !== currentExam.savedTabulation.records.length)
  );

  // Compute NCTB Class and Section Merit Ranks across active candidates with sent marks (used for Snapshot & Preview)
  const allActiveCandidates = students.filter(
    (s) =>
      s.status === 'Active' &&
      sentStudentIds.has(s.id) &&
      (!currentExam.targetClasses?.length || currentExam.targetClasses.includes(s.className))
  );
  const allCompiledCandidates = allActiveCandidates.map((stu) =>
    compileStudentExamRecord(stu, currentExam, subjects, sentExamMarks, {
      combinePairedPapers,
      pairedPaperPassPolicy,
      gradingMode:
        tabGradingOverride === 'exam-default' ? undefined : effectiveTabGradingMode,
    })
  );
  const rankedExamResults = computeClassAndSectionMeritRanks(allCompiledCandidates);
  const rankedMap = new Map(rankedExamResults.map((r) => [r.studentId, r]));

  const tabStudents = !isTabQueried
    ? []
    : students.filter((s) => {
        if (joinedMode === 'single') {
          if (!sentStudentIds.has(s.id)) return false;
          if (currentExam.targetClasses?.length && !currentExam.targetClasses.includes(s.className)) {
            return false;
          }
        } else if (!sentJoinedStudentIds.has(s.id)) {
          return false;
        }
        if (tabYear && tabYear !== 'ALL' && s.batchCycle && s.batchCycle !== tabYear) return false;
        if (effectiveTabClass !== 'ALL' && s.className !== effectiveTabClass) return false;
        if (effectiveTabGroup !== 'ALL' && s.group !== effectiveTabGroup) return false;
        if (effectiveTabSection !== 'ALL' && s.sectionName !== effectiveTabSection) return false;
        return true;
      });

  // Compute ranks for joined exams if joinedMode !== 'single'
  const allJoinedActiveCandidates =
    joinedMode === 'single' || !isTabQueried
      ? []
      : students.filter((s) => s.status === 'Active' && sentJoinedStudentIds.has(s.id));
  const allJoinedCandidates =
    joinedMode === 'single'
      ? []
      : allJoinedActiveCandidates.map((stu) => {
          const joined = compileJoinedExamRecord(
            stu,
            selectedJoinedExams.length ? selectedJoinedExams : [currentExam],
            subjects,
            sentJoinedMarks,
            joinedMode,
            {
              combinePairedPapers,
              pairedPaperPassPolicy,
              gradingMode: effectiveTabGradingMode,
            }
          );
          const pct =
            joined.joinedFullMarks > 0
              ? Number(((joined.joinedTotalMarks / joined.joinedFullMarks) * 100).toFixed(1))
              : 0;
          return {
            id: `joined-${stu.id}`,
            examId: 'joined',
            examTitle: 'Combined Terms',
            term: 'Combined',
            academicYear: currentExam.academicYear,
            studentId: stu.id,
            studentName: stu.fullName,
            rollNumber: stu.rollNumber,
            registrationNumber: stu.registrationNumber || stu.systemId,
            systemId: stu.systemId,
            className: stu.className,
            sectionName: stu.sectionName,
            group: stu.group,
            shift: stu.shift,
            fatherName: stu.fatherName,
            motherName: stu.motherName,
            totalMarksObtained: joined.joinedTotalMarks,
            totalFullMarks: joined.joinedFullMarks,
            percentage: pct,
            gradingMode: effectiveTabGradingMode,
            gpaWithoutFourth: joined.joinedGPA,
            fourthSubjectBonus: 0,
            finalGPA: joined.joinedGPA,
            finalLetterGrade: joined.joinedLetterGrade,
            isPassed: joined.isPassed,
            failedSubjectCodes: [],
            subjects: joined.joinedSubjects,
            publishedAt: new Date().toISOString(),
          };
        });
  const rankedJoinedResults =
    joinedMode === 'single' ? [] : computeClassAndSectionMeritRanks(allJoinedCandidates);
  const rankedJoinedMap = new Map(rankedJoinedResults.map((r) => [r.studentId, r]));

  const compiledTabRecords = tabStudents.map((stu) => {
    if (joinedMode === 'single') {
      return (
        rankedMap.get(stu.id) ||
        compileStudentExamRecord(stu, currentExam, subjects, sentExamMarks, {
          combinePairedPapers,
          pairedPaperPassPolicy,
          gradingMode: effectiveTabGradingMode,
        })
      );
    }
    const joinedRec = rankedJoinedMap.get(stu.id);
    if (joinedRec) return joinedRec;
    const joined = compileJoinedExamRecord(
      stu,
      selectedJoinedExams.length ? selectedJoinedExams : [currentExam],
      subjects,
      sentJoinedMarks,
      joinedMode,
      {
        combinePairedPapers,
        pairedPaperPassPolicy,
        gradingMode: effectiveTabGradingMode,
      }
    );
    const pct =
      joined.joinedFullMarks > 0
        ? Number(((joined.joinedTotalMarks / joined.joinedFullMarks) * 100).toFixed(1))
        : 0;
    return {
      id: `joined-${stu.id}`,
      examId: 'joined',
      examTitle: 'Combined Terms',
      term: 'Combined',
      academicYear: currentExam.academicYear,
      studentId: stu.id,
      studentName: stu.fullName,
      rollNumber: stu.rollNumber,
      registrationNumber: stu.registrationNumber || stu.systemId,
      systemId: stu.systemId,
      className: stu.className,
      sectionName: stu.sectionName,
      group: stu.group,
      shift: stu.shift,
      fatherName: stu.fatherName,
      motherName: stu.motherName,
      totalMarksObtained: joined.joinedTotalMarks,
      totalFullMarks: joined.joinedFullMarks,
      percentage: pct,
      gradingMode: effectiveTabGradingMode,
      gpaWithoutFourth: joined.joinedGPA,
      fourthSubjectBonus: 0,
      finalGPA: joined.joinedGPA,
      finalLetterGrade: joined.joinedLetterGrade,
      isPassed: joined.isPassed,
      classRank: 0,
      sectionRank: 0,
      failedSubjectCodes: [],
      subjects: joined.joinedSubjects,
      publishedAt: new Date().toISOString(),
    };
  });

  const tabulationRows = compiledTabRecords.map((rec, i) => {
    const stu = tabStudents[i];
    const pct =
      rec.percentage ??
      (rec.totalFullMarks > 0
        ? Number(((rec.totalMarksObtained / rec.totalFullMarks) * 100).toFixed(1))
        : 0);
    return {
      student: stu,
      classRank: rec.classRank || 1,
      sectionRank: rec.sectionRank || 1,
      totalObtained: rec.totalMarksObtained,
      totalFull: rec.totalFullMarks,
      percentage: pct,
      gpaWithoutFourth: rec.gpaWithoutFourth,
      fourthBonus: rec.fourthSubjectBonus,
      finalGPA: rec.finalGPA,
      finalGrade: rec.finalLetterGrade,
      isPassed: rec.isPassed,
      failedSubjects: rec.failedSubjectCodes,
      subjects: rec.subjects,
    };
  });

  // Collect distinct subjects and components across the tabulation cohort (including Paired 1st & 2nd paper CQ/MCQ + Combined Total/GP/Grade!)
  const cohortSubjectCodes = Array.from(
    new Set(tabulationRows.flatMap((r) => r.subjects.map((s) => s.subjectCode)))
  );
  const cohortSubjectsList = sortSubjectsByOrder(
    cohortSubjectCodes.map((code) => {
      const subObj =
        subjects.find(
          (s) =>
            s.code === code &&
            (!effectiveTabClass || effectiveTabClass === 'ALL' || s.classLevel === effectiveTabClass)
        ) || subjects.find((s) => s.code === code);
      const anySubInCohort = tabulationRows
        .flatMap((r) => r.subjects)
        .find((s) => s.subjectCode === code);
      const pairedSample = tabulationRows
        .flatMap((r) => r.subjects)
        .find((s) => s.subjectCode === code && s.combinedPapers && s.combinedPapers.length > 1);
      const isPaired = Boolean(pairedSample?.combinedPapers && pairedSample.combinedPapers.length > 1);

      type PairedPaperColGroup = {
        paperIndex: number;
        paperLabel: string;
        shortPrefix: string;
        subjectCode: string;
        hasCt: boolean;
        hasCq: boolean;
        hasMcq: boolean;
        hasPrac: boolean;
        subCols: Array<{ key: 'ct' | 'cq' | 'mcq' | 'prac'; header: string }>;
      };

      const pairedPaperCols: PairedPaperColGroup[] = isPaired
        ? pairedSample!.combinedPapers!.map((p, idx) => {
            const paperSubObj =
              subjects.find(
                (s) =>
                  s.code === p.subjectCode &&
                  (!effectiveTabClass ||
                    effectiveTabClass === 'ALL' ||
                    s.classLevel === effectiveTabClass)
              ) || subjects.find((s) => s.code === p.subjectCode);
            const cohortPaperSamples = tabulationRows
              .map((r) => r.subjects.find((x) => x.subjectCode === code)?.combinedPapers?.[idx])
              .filter(Boolean);
            const pHasCt =
              currentExam.enableCT ||
              cohortPaperSamples.some((cp) => cp?.ctEnabled || typeof cp?.ct === 'number');
            const pHasCq = cohortPaperSamples.some((cp) =>
              typeof cp?.cqEnabled === 'boolean'
                ? cp.cqEnabled
                : paperSubObj
                ? isSubjectComponentEnabled(paperSubObj.components.cq)
                : true
            );
            const pHasMcq = cohortPaperSamples.some((cp) =>
              typeof cp?.mcqEnabled === 'boolean'
                ? cp.mcqEnabled
                : paperSubObj
                ? isSubjectComponentEnabled(paperSubObj.components.mcq)
                : Number(cp?.mcq || 0) > 0
            );
            const pHasPrac = cohortPaperSamples.some((cp) =>
              typeof cp?.practicalEnabled === 'boolean'
                ? cp.practicalEnabled
                : paperSubObj
                ? isSubjectComponentEnabled(paperSubObj.components.practical)
                : Number(cp?.practical || 0) > 0
            );
            const shortPrefix = p.subjectName.toLowerCase().includes('1st')
              ? '1st'
              : p.subjectName.toLowerCase().includes('2nd')
              ? '2nd'
              : `P${idx + 1}`;
            const subCols: Array<{ key: 'ct' | 'cq' | 'mcq' | 'prac'; header: string }> = [];
            if (pHasCq) subCols.push({ key: 'cq', header: `${shortPrefix} CQ` });
            if (pHasMcq) subCols.push({ key: 'mcq', header: `${shortPrefix} MCQ` });
            if (pHasPrac) subCols.push({ key: 'prac', header: `${shortPrefix} Prac` });
            if (pHasCt) subCols.push({ key: 'ct', header: `${shortPrefix} CT` });
            if (subCols.length === 0) subCols.push({ key: 'cq', header: `${shortPrefix} CQ` });

            return {
              paperIndex: idx,
              paperLabel: `${shortPrefix} (${p.subjectCode})`,
              shortPrefix,
              subjectCode: p.subjectCode,
              hasCt: pHasCt,
              hasCq: pHasCq,
              hasMcq: pHasMcq,
              hasPrac: pHasPrac,
              subCols,
            };
          })
        : [];

      const pairedLeadCols = pairedPaperCols.reduce((sum, pc) => sum + pc.subCols.length, 0);
      const hasCt =
        !isPaired &&
        (currentExam.enableCT ||
          Boolean(anySubInCohort?.ctEnabled || anySubInCohort?.ct !== undefined));
      const hasCq = !isPaired && (subObj ? isSubjectComponentEnabled(subObj.components.cq) : true);
      const hasMcq = !isPaired && (subObj ? isSubjectComponentEnabled(subObj.components.mcq) : false);
      const hasPrac =
        !isPaired && (subObj ? isSubjectComponentEnabled(subObj.components.practical) : false);
      const hasConvertedSub =
        !isPaired &&
        Boolean(
          tabulationRows.some(
            (r) => r.subjects.find((x) => x.subjectCode === code)?.writtenConversionActive
          ) ||
            (subObj &&
              ((hasCq && getEffectiveConversionPercent(subObj.components.cq.conversionPercent) < 100) ||
                (hasMcq && getEffectiveConversionPercent(subObj.components.mcq.conversionPercent) < 100) ||
                (hasPrac && getEffectiveConversionPercent(subObj.components.practical.conversionPercent) < 100)))
        );
      const convLabel =
        anySubInCohort?.writtenConversionLabel ||
        (currentExam.enableCT && (currentExam.writtenRatioPercent ?? 100) < 100
          ? `${currentExam.writtenRatioPercent}%`
          : 'Conv.');
      const activeCustom = !isPaired && subObj ? getActiveSubjectCustomComponents(subObj) : [];
      const colSpan = isPaired
        ? pairedLeadCols + (isTabMarksOnly ? 2 : 3) // Papers CQ/MCQ + Comb Total + (GP + Grade | Res)
        : (hasCq ? 1 : 0) +
          (hasMcq ? 1 : 0) +
          (hasPrac ? 1 : 0) +
          (hasConvertedSub ? 1 : 0) +
          (hasCt ? 1 : 0) +
          activeCustom.length +
          2; // + Total + Grade/Status
      return {
        code,
        name: subObj?.name || anySubInCohort?.subjectName || code,
        order: subObj?.order ?? anySubInCohort?.order,
        isPaired,
        pairedPaperCols,
        pairedLeadCols,
        hasCt,
        hasCq,
        hasMcq,
        hasPrac,
        hasConvertedSub,
        convLabel,
        activeCustom,
        colSpan,
      };
    })
  );

  const cohortSubjectHighestMarks = computeSubjectHighestMarksMap(compiledTabRecords);
  const cohortHighestGrandTotal = tabulationRows.reduce(
    (max, r) => (r.totalObtained > max ? r.totalObtained : max),
    0
  );
  const cohortHighestGpa = tabulationRows.reduce(
    (max, r) => (r.finalGPA > max ? r.finalGPA : max),
    0
  );

  const passedCount = tabulationRows.filter((r) => r.isPassed).length;
  const aPlusCount = tabulationRows.filter((r) => r.finalGrade === 'A+').length;

  const handleExportTabulationCsv = () => {
    const subjectHeaders = cohortSubjectsList.flatMap((sub) => {
      const cols: string[] = [];
      if (sub.isPaired) {
        for (const pc of sub.pairedPaperCols) {
          for (const sc of pc.subCols) {
            cols.push(`"${sub.name} ${sc.header}"`);
          }
        }
        cols.push(`"${sub.code} Comb Total"`);
        if (isTabMarksOnly) {
          cols.push(`"${sub.code} Result"`);
        } else {
          cols.push(`"${sub.code} GP"`);
          cols.push(`"${sub.code} Grade"`);
        }
        return cols;
      }
      if (sub.hasCq) cols.push(`"${sub.code} CQ"`);
      if (sub.hasMcq) cols.push(`"${sub.code} MCQ"`);
      if (sub.hasPrac) cols.push(`"${sub.code} Prac"`);
      if (sub.hasConvertedSub) cols.push(`"${sub.code} Sub (${sub.convLabel})"`);
      if (sub.hasCt) cols.push(`"${sub.code} CT"`);
      for (const c of sub.activeCustom) {
        cols.push(`"${sub.code} ${c.label}"`);
      }
      cols.push(`"${sub.code} Total"`);
      cols.push(`"${sub.code} ${isTabMarksOnly ? 'Result' : 'Grade'}"`);
      return cols;
    });

    const summaryHeaders = isTabMarksOnly
      ? ['Total Obtained', 'Full Marks', 'Percentage %', 'Status', 'Class Rank', 'Section Rank']
      : [
          'Total Obtained',
          'Full Marks',
          'Percentage %',
          'Core GPA',
          '4th Bonus',
          'Final GPA',
          'Grade',
          'Status',
          'Class Rank',
          'Section Rank',
        ];

    const headers = [
      'Roll',
      'System ID',
      'Student Name',
      'Class',
      'Section',
      'Group',
      ...subjectHeaders,
      ...summaryHeaders,
    ].join(',');

    const rows = tabulationRows.map((r) => {
      const subjectCells = cohortSubjectsList.flatMap((colSub) => {
        const stuSub = r.subjects.find((s) => s.subjectCode === colSub.code);
        const cells: Array<string | number> = [];
        if (!stuSub) {
          for (let i = 0; i < colSub.colSpan; i++) cells.push('');
          return cells;
        }
        if (colSub.isPaired) {
          const papers = stuSub.combinedPapers || [];
          for (const pc of colSub.pairedPaperCols) {
            const p = papers[pc.paperIndex];
            for (const sc of pc.subCols) {
              if (!p) {
                cells.push('—');
              } else if (p.isAbsent) {
                cells.push('AB');
              } else if (sc.key === 'ct') {
                cells.push(formatCleanMark(p.ct));
              } else if (sc.key === 'cq') {
                cells.push(formatCleanMark(p.cq));
              } else if (sc.key === 'mcq') {
                cells.push(formatCleanMark(p.mcq));
              } else {
                cells.push(formatCleanMark(p.practical));
              }
            }
          }
          cells.push(stuSub.isAbsent ? 'AB' : formatCleanMark(stuSub.total));
          if (isTabMarksOnly) {
            cells.push(stuSub.isPassed ? 'Pass' : 'Fail');
          } else {
            cells.push(stuSub.isAbsent ? '0.0' : stuSub.gradePoint.toFixed(1));
            cells.push(stuSub.letterGrade);
          }
          return cells;
        }
        if (stuSub.isAbsent) {
          if (colSub.hasCq) cells.push('AB');
          if (colSub.hasMcq) cells.push('AB');
          if (colSub.hasPrac) cells.push('AB');
          if (colSub.hasConvertedSub) cells.push('AB');
          if (colSub.hasCt) cells.push('AB');
          for (const _c of colSub.activeCustom) cells.push('AB');
          cells.push(0);
          cells.push(isTabMarksOnly ? 'Fail' : 'F');
          return cells;
        }
        if (colSub.hasCq) cells.push(formatCleanMark(stuSub.cq));
        if (colSub.hasMcq) cells.push(formatCleanMark(stuSub.mcq));
        if (colSub.hasPrac) cells.push(formatCleanMark(stuSub.practical));
        if (colSub.hasConvertedSub) {
          cells.push(
            formatCleanMark(stuSub.writtenConvertedSubtotal ?? stuSub.cq + stuSub.mcq + stuSub.practical)
          );
        }
        if (colSub.hasCt) cells.push(stuSub.ct !== undefined ? formatCleanMark(stuSub.ct) : '');
        for (const c of colSub.activeCustom) {
          const customMatch = (stuSub.customComponents || []).find((cc) => cc.id === c.id);
          cells.push(customMatch ? formatCleanMark(customMatch.convertedMarks) : '');
        }
        cells.push(formatCleanMark(stuSub.total));
        cells.push(isTabMarksOnly ? (stuSub.isPassed ? 'Pass' : 'Fail') : stuSub.letterGrade);
        return cells;
      });

      const summaryCells = isTabMarksOnly
        ? [
            formatCleanMark(r.totalObtained),
            formatCleanMark(r.totalFull),
            `${r.percentage}%`,
            r.isPassed ? 'Passed' : 'Failed',
            r.classRank,
            r.sectionRank,
          ]
        : [
            formatCleanMark(r.totalObtained),
            formatCleanMark(r.totalFull),
            `${r.percentage}%`,
            r.gpaWithoutFourth.toFixed(2),
            r.fourthBonus.toFixed(2),
            r.finalGPA.toFixed(2),
            r.finalGrade,
            r.isPassed ? 'Passed' : 'Failed',
            r.classRank,
            r.sectionRank,
          ];

      return [
        r.student.rollNumber,
        r.student.systemId,
        `"${r.student.fullName.replace(/"/g, '""')}"`,
        `"${r.student.className}"`,
        `"${r.student.sectionName}"`,
        `"${r.student.group}"`,
        ...subjectCells,
        ...summaryCells,
      ].join(',');
    });

    const highestSubjectCells = cohortSubjectsList.flatMap((colSub) => {
      const cells: Array<string | number> = [];
      const padCount = colSub.isPaired
        ? colSub.pairedLeadCols
        : (colSub.hasCq ? 1 : 0) +
          (colSub.hasMcq ? 1 : 0) +
          (colSub.hasPrac ? 1 : 0) +
          (colSub.hasConvertedSub ? 1 : 0) +
          (colSub.hasCt ? 1 : 0) +
          colSub.activeCustom.length;
      for (let i = 0; i < padCount; i++) cells.push('');
      cells.push(
        cohortSubjectHighestMarks[colSub.code] !== undefined
          ? formatCleanMark(cohortSubjectHighestMarks[colSub.code])
          : ''
      );
      if (colSub.isPaired && !isTabMarksOnly) {
        cells.push('');
        cells.push('');
      } else {
        cells.push('');
      }
      return cells;
    });
    const highestRow = [
      '',
      '',
      '"HIGHEST IN SUBJECT"',
      '',
      '',
      '',
      ...highestSubjectCells,
      cohortHighestGrandTotal,
      '',
      '',
      ...(isTabMarksOnly ? ['', '', ''] : ['', '', cohortHighestGpa.toFixed(2), '', '', '', '']),
    ].join(',');

    const blob = new Blob([[headers, ...rows, highestRow].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tabulation_${currentExam.term.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Marksheet Preview (prefers Official Saved Tabulation Snapshot when available)
  const selectedStudentForPreview =
    students.find((s) => s.id === previewStudentId) || students[0];
  const getPreviewCompiledResult = (stu: (typeof students)[number]) => {
    const savedRec = currentExam.savedTabulation?.records.find((r) => r.studentId === stu.id);
    if (savedRec) {
      return {
        ...savedRec,
        gradingMode: savedRec.gradingMode || resolveExamGradingMode(currentExam, stu.className),
      };
    }
    return (
      rankedMap.get(stu.id) ||
      compileStudentExamRecord(
        stu,
        currentExam,
        subjects,
        sentExamMarks.length > 0 ? sentExamMarks : markEntries,
        {
          combinePairedPapers,
          pairedPaperPassPolicy,
          gradingMode: resolveExamGradingMode(currentExam, stu.className),
        }
      )
    );
  };
  const compiledResult = selectedStudentForPreview
    ? getPreviewCompiledResult(selectedStudentForPreview)
    : null;

  const handleGeneratePreviewQr = (targetResult = compiledResult) => {
    if (!targetResult) return;
    generateQrDataUrl(
      `https://aethelgard.edu/verify?res=${targetResult.id}&sysId=${targetResult.systemId}`
    ).then(setPreviewQr);
  };

  return (
    <div className="flex flex-col w-full space-y-6">
      {/* Header & Exam Selector */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 no-print">
        <div>
          <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-container font-semibold">
            NCTB Examination Engine &amp; Publication Console
          </span>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
            Examinations, Routine, Tabulation &amp; Reports
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
            Announce exams, assign paper inspectors, bulk-import marks via Excel, review 6 analytics reports, and publish A4 marksheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={currentExam.id}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedExamId(nextId);
              setConfirmDeleteExamId(null);
              const nextExam = exams.find((x) => x.id === nextId);
              if (nextExam) {
                setStationeryMode(nextExam.stationeryMode);
                setCustomBgUrl(nextExam.marksheetBgUrl || '');
                setSignatories(nextExam.signatories);
                setScheduleInput(nextExam.scheduledPublishAt || '');
                setActiveExamEnableCT(Boolean(nextExam.enableCT));
                setActiveExamCtMax(nextExam.ctMaxMarks ?? 20);
                setActiveExamWrittenRatio(nextExam.writtenRatioPercent ?? 80);
                setActiveExamGradingMode(nextExam.gradingMode || 'gpa');
                setActiveExamTargetClasses(nextExam.targetClasses ?? []);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-bold text-primary-container max-w-xs"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                [{ex.status}] {ex.term} ({ex.academicYear})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-surface-container-low border border-outline-variant/30 w-fit no-print">
        {(
          [
            { id: 'announcements', label: '1. Setup, Publish & Routine' },
            { id: 'registration-examiners', label: '2. Bulk Elective & 4th Subject' },
            { id: 'mark-entry', label: '3. Mark Entry & Excel' },
            { id: 'tabulation-joined', label: '4. Tabulation & 6 Reports' },
            { id: 'stationery-signatories', label: '5. Marksheet Studio' },
            { id: 'preview-marksheet', label: '6. A4 Marksheet Preview' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              if (tab.id === 'preview-marksheet') handleGeneratePreviewQr();
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-primary-container text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {saveFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2 no-print">
          <span className="material-symbols-outlined text-[18px]">check_circle</span>
          <span>{saveFeedback}</span>
        </div>
      )}

      {/* SUB-TAB 1: EXAM ANNOUNCEMENT, PUBLICATION & ROUTINE */}
      {subTab === 'announcements' && (
        <div className="space-y-4">
          {/* Top Row: Collapsible Announce Exam & Active Exam Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <form
              onSubmit={handleCreateExam}
              className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden text-xs"
            >
              <button
                type="button"
                aria-expanded={isAnnounceExamOpen}
                onClick={() => setIsAnnounceExamOpen((prev) => !prev)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-surface-container-low/50 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-on-surface">
                      Announce New Examination
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-primary-fixed/40 text-primary-container text-[10px] font-bold">
                      New Exam
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                    Create an examination term, target classes &amp; optional Class Test (CT) scheme
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-on-surface-variant shrink-0 transition-transform duration-200 ${
                    isAnnounceExamOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAnnounceExamOpen && (
                <div className="px-5 pb-5 pt-3 border-t border-outline-variant/20 space-y-4">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Examination Title *</label>
                <input
                  type="text"
                  required
                  placeholder={`e.g. Academic Session ${
                    newExamYear ||
                    new Intl.DateTimeFormat('en-CA', {
                      timeZone: 'Asia/Dhaka',
                      year: 'numeric',
                    }).format(new Date())
                  } • Term 2 Final Examination`}
                  value={newExamTitle}
                  onChange={(e) => setNewExamTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Term Name</label>
                  <input
                    type="text"
                    value={newExamTerm}
                    onChange={(e) => setNewExamTerm(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Academic Year</label>
                  <select
                    value={newExamYear}
                    onChange={(e) => setNewExamYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
                  >
                    {instituteSessions.map((sess) => (
                      <option key={sess.year} value={sess.year}>
                        {sess.year}
                        {sess.isCurrent ? ' (Active)' : sess.status === 'upcoming' ? ' (Upcoming)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {visibleClasses.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-on-surface-variant">
                      Target Classes (Unchecked = All Classes)
                    </label>
                    {newExamTargetClasses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setNewExamTargetClasses([])}
                        className="text-[11px] font-semibold text-primary-container hover:underline cursor-pointer"
                      >
                        Reset to All
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleClasses.map((cls) => {
                      const checked = newExamTargetClasses.includes(cls.name);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() =>
                            setNewExamTargetClasses((prev) =>
                              prev.includes(cls.name)
                                ? prev.filter((c) => c !== cls.name)
                                : [...prev, cls.name]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                            checked
                              ? 'bg-primary-container text-on-primary border-primary-container'
                              : 'bg-surface-container-low border-outline-variant/30 text-on-surface'
                          }`}
                        >
                          {cls.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Assessment Scheme: Class Test (CT) */}
              <div className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-on-surface flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newExamEnableCT}
                      onChange={(e) => setNewExamEnableCT(e.target.checked)}
                      className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
                    />
                    <span>Include Class Test (CT) Marks</span>
                  </label>
                  <span className="text-[10px] font-mono text-on-surface-variant">
                    {newExamEnableCT ? 'Optional CT Active' : 'CT Hidden'}
                  </span>
                </div>
                {newExamEnableCT && (
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-outline-variant/15">
                    <div>
                      <label className="block text-[10px] text-on-surface-variant font-medium">CT Max Marks</label>
                      <input
                        type="number"
                        min={5}
                        max={50}
                        value={newExamCtMax}
                        onChange={(e) => setNewExamCtMax(parseInt(e.target.value, 10) || 20)}
                        className="w-full px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-on-surface-variant font-medium">Written Weight %</label>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={newExamWrittenRatio}
                        onChange={(e) => setNewExamWrittenRatio(parseInt(e.target.value, 10) || 80)}
                        className="w-full px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Default Result Calculation Mode
                </label>
                <select
                  value={newExamGradingMode}
                  onChange={(e) => setNewExamGradingMode(e.target.value as 'gpa' | 'marks-only')}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  <option value="gpa">With GPA (NCTB 5.00 Grade &amp; Merit Rank)</option>
                  <option value="marks-only">Without GPA (Marks-Only · Total, % &amp; Rank)</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold cursor-pointer"
              >
                Announce &amp; Open Marks Entry
              </button>
                </div>
              )}
            </form>

            {/* Publication, Assessment Scheme & Delete Control Card */}
            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden text-xs">
              <button
                type="button"
                aria-expanded={isActiveControlsOpen}
                onClick={() => setIsActiveControlsOpen((prev) => !prev)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-surface-container-low/50 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-on-surface">Active Exam Controls</h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold ${
                        currentExam.status === 'Published'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-surface-container text-primary-container'
                      }`}
                    >
                      {currentExam.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                    Selected Exam: <strong className="text-on-surface">{currentExam.title}</strong>
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-on-surface-variant shrink-0 transition-transform duration-200 ${
                    isActiveControlsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isActiveControlsOpen && (
                <div className="px-5 pb-5 pt-3 border-t border-outline-variant/20 space-y-4">

              {/* Active Exam CT, Grading Mode & Target Classes */}
              <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-on-surface flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeExamEnableCT}
                      onChange={(e) => setActiveExamEnableCT(e.target.checked)}
                      className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
                    />
                    <span>Enable Class Test (CT) Column</span>
                  </label>
                  <span className="text-[10px] font-mono text-on-surface-variant">
                    {activeExamEnableCT ? 'CT Active' : 'CT Hidden'}
                  </span>
                </div>

                {activeExamEnableCT && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline-variant/15">
                    <div>
                      <label className="block text-[10px] text-on-surface-variant font-medium">CT Max Marks</label>
                      <input
                        type="number"
                        min={5}
                        max={50}
                        value={activeExamCtMax}
                        onChange={(e) => setActiveExamCtMax(parseInt(e.target.value, 10) || 20)}
                        className="w-full px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-on-surface-variant font-medium">Written Weight %</label>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={activeExamWrittenRatio}
                        onChange={(e) => setActiveExamWrittenRatio(parseInt(e.target.value, 10) || 80)}
                        className="w-full px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-outline-variant/15 space-y-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Default Result Grading Mode
                  </label>
                  <select
                    value={activeExamGradingMode}
                    onChange={(e) => setActiveExamGradingMode(e.target.value as 'gpa' | 'marks-only')}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold text-xs"
                  >
                    <option value="gpa">With GPA (NCTB 5.00 Grade &amp; Merit Rank)</option>
                    <option value="marks-only">Without GPA (Marks-Only · Total, % &amp; Rank)</option>
                  </select>
                </div>

                {visibleClasses.length > 0 && (
                  <div className="pt-2 border-t border-outline-variant/15 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        Target Classes ({activeExamTargetClasses.length === 0 ? 'All Classes' : `${activeExamTargetClasses.length} selected`})
                      </label>
                      {activeExamTargetClasses.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveExamTargetClasses([])}
                          className="text-[10px] font-semibold text-primary-container hover:underline cursor-pointer"
                        >
                          Reset All
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {visibleClasses.map((cls) => {
                        const selected = activeExamTargetClasses.includes(cls.name);
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() =>
                              setActiveExamTargetClasses((prev) =>
                                prev.includes(cls.name)
                                  ? prev.filter((c) => c !== cls.name)
                                  : [...prev, cls.name]
                              )
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                              selected
                                ? 'bg-primary-container text-on-primary border-primary-container'
                                : 'bg-white text-on-surface border-outline-variant/30 hover:bg-surface-container'
                            }`}
                          >
                            {cls.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between text-[11px] text-on-surface-variant">
                  <span>
                    Excluded Subjects: <strong className="text-on-surface">{(currentExam.excludedSubjectIds || []).length}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsRoutineConsoleOpen(true)}
                    className="text-primary-container font-semibold hover:underline cursor-pointer"
                  >
                    Customize per class below &darr;
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveActiveExamAssessment}
                  className="w-full py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold cursor-pointer"
                >
                  Save Grading, CT &amp; Target Classes
                </button>
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-on-surface-variant">
                  Schedule Auto-Publication Date &amp; Time
                </label>
                <div className="flex gap-2">
                  <input
                    type="datetime-local"
                    value={scheduleInput}
                    onChange={(e) => setScheduleInput(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSchedulePublish}
                    className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
                  >
                    Schedule
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handlePublishExamNow}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[18px]">campaign</span>
                    <span>{currentExam.status === 'Published' ? 'Re-Publish Results' : 'Publish Results Live Now'}</span>
                  </button>
                  {currentExam.status === 'Published' && (
                    <button
                      type="button"
                      onClick={handleUnpublishExamNow}
                      className="py-2.5 px-3.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
                      title="Withdraw from the public results portal back to Draft"
                    >
                      <EyeOff className="w-4 h-4" />
                      <span>Unpublish to Draft</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPublicPreviewClass(rClass || '');
                    setShowPublicPreviewModal(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface font-bold cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <Eye className="w-4 h-4 text-primary-container" />
                  <span>Preview Public Result (Admin Test · Works in Draft)</span>
                </button>
              </div>

              <div className="pt-2 border-t border-outline-variant/20 flex items-center justify-between gap-2">
                {confirmDeleteExamId === currentExam.id ? (
                  <div className="flex items-center justify-between w-full gap-2">
                    <span className="text-[11px] font-semibold text-error">Delete exam &amp; marks?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const toDeleteId = currentExam.id;
                          const remaining = exams.filter((x) => x.id !== toDeleteId);
                          deleteExam(toDeleteId);
                          setSelectedExamId(remaining[0]?.id || '');
                          setConfirmDeleteExamId(null);
                          showToast(`Deleted examination "${currentExam.title}".`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-error text-on-error font-bold cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExamId(null)}
                        className="px-3 py-1.5 rounded-lg bg-surface-container font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteExamId(currentExam.id)}
                    className="text-[11px] font-semibold text-error hover:underline cursor-pointer"
                  >
                    Delete This Examination
                  </button>
                )}
              </div>
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Collapsible Query-First Unified Routine, Subject Inclusion & Paper Inspector Matrix */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden text-xs">
            <button
              type="button"
              aria-expanded={isRoutineConsoleOpen}
              onClick={() => setIsRoutineConsoleOpen((prev) => !prev)}
              className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-surface-container-low/50 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary-container block">
                  Query-First Routine &amp; Examiner Console
                </span>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <h2 className="text-base font-bold text-on-surface">
                    Step 2 &bull; Subject Inclusion, Routine &amp; Paper Inspectors
                  </h2>
                  {rClass && (
                    <span className="px-2 py-0.5 rounded-full bg-primary-fixed/40 text-primary-container text-[10px] font-bold">
                      {rClass}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Select a Class to manage its subject checklist, paper inspector matrix, and exam schedule cleanly.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant/25 font-mono text-[11px] font-semibold text-on-surface-variant">
                  {(currentExam.examRoutine || []).length} Slots &middot; {(currentExam.examinerAssignments || []).length} Inspectors
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-on-surface-variant transition-transform duration-200 ${
                    isRoutineConsoleOpen ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {isRoutineConsoleOpen && (
              <div className="p-5 pt-4 border-t border-outline-variant/20 space-y-5">
            {/* Query-First Filter Bar */}
            <div className="rounded-xl bg-surface-container-low/50 border border-outline-variant/20 p-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/20 pb-2.5">
                <div className="font-bold text-on-surface">
                  Class &amp; Track Filter
                </div>
                {rClass && (
                  <button
                    type="button"
                    onClick={() => {
                      setRClass('');
                      setRGroup('All');
                      setRSection('Common');
                      setRSubjectId('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 font-semibold text-[11px] cursor-pointer"
                  >
                    Clear Filter
                  </button>
                )}
              </div>

              <div className={`grid grid-cols-1 sm:grid-cols-2 ${rClassHasSections ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Academic Year</label>
                  <select
                    value={rYear}
                    onChange={(e) => setRYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
                  >
                    {instituteSessions.map((sess) => (
                      <option key={sess.year} value={sess.year}>
                        {sess.year}
                        {sess.isCurrent ? ' (Active)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Class *</label>
                  <select
                    value={rClass}
                    onChange={(e) => {
                      const nextCls = e.target.value;
                      setRClass(nextCls);
                      setRGroup('All');
                      setRSection('Common');
                      const firstSub = nextCls ? subjects.find((s) => s.classLevel === nextCls) : undefined;
                      setRSubjectId(firstSub?.id || '');
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-primary-container"
                  >
                    <option value="">-- Select Class --</option>
                    {markEntryClasses.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Group</label>
                  {rClass && rClassGroups.length === 0 ? (
                    <select
                      value="General"
                      disabled
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold text-on-surface-variant disabled:opacity-80"
                    >
                      <option value="General">General</option>
                    </select>
                  ) : (
                    <select
                      value={effectiveRGroup}
                      disabled={!rClass}
                      onChange={(e) => {
                        const nextGrp = e.target.value as 'All' | AcademicGroup;
                        setRGroup(nextGrp);
                        const firstSub = rClass
                          ? subjects.find(
                              (s) => s.classLevel === rClass && (nextGrp === 'All' || subjectAppliesToGroup(s, nextGrp))
                            )
                          : undefined;
                        setRSubjectId(firstSub?.id || '');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold disabled:opacity-50"
                    >
                      <option value="All">General / All Groups</option>
                      {rClassGroups.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {rClassHasSections && (
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Section Filter</label>
                    <select
                      value={rSection}
                      disabled={!rClass}
                      onChange={(e) => setRSection(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold disabled:opacity-50"
                    >
                      <option value="Common">All Sections (Combined)</option>
                      {rClassSectionPool.map((sec) => (
                        <option key={sec} value={sec}>
                          Section {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {!rClass ? (
              <div className="rounded-2xl bg-surface-container-lowest border border-dashed border-outline-variant/40 p-8 text-center space-y-4 text-xs">
                <div className="w-11 h-11 rounded-2xl bg-primary-fixed/40 text-primary-container flex items-center justify-center mx-auto">
                  <Filter className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-on-surface">
                    Select a Class to Manage Subjects, Routine &amp; Paper Inspectors
                  </h3>
                  <p className="text-on-surface-variant max-w-md mx-auto">
                    Nothing is loaded by default so switching between classes stays uncluttered. Choose any target class below to open its routine &amp; examiner matrix:
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {markEntryClasses.map((c) => {
                    const slotCount = (currentExam.examRoutine || []).filter(
                      (slot) => slot.className === c.name
                    ).length;
                    const inspectorCount = (currentExam.examinerAssignments || []).filter(
                      (a) => a.className === c.name
                    ).length;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setRClass(c.name);
                          setRGroup('All');
                          setRSection('Common');
                          const firstSub = subjects.find((s) => s.classLevel === c.name);
                          setRSubjectId(firstSub?.id || '');
                        }}
                        className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-primary-fixed/30 border border-outline-variant/30 text-on-surface font-semibold cursor-pointer inline-flex items-center gap-2 transition-colors"
                      >
                        <span>{c.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white text-on-surface-variant border border-outline-variant/20">
                          {slotCount} slots &middot; {inspectorCount} exp
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                {/* Step 2A: Per-Class Subject Inclusion Checklist */}
                {(() => {
                    const classSubjects = sortSubjectsByOrder(
                      subjects.filter((s) => s.classLevel === rClass)
                    );
                    const currentExcluded = currentExam.excludedSubjectIds || [];
                    const includedCount = classSubjects.filter((s) => !currentExcluded.includes(s.id)).length;

                    const toggleClassSubject = (subjectId: string, include: boolean) => {
                      const nextExcluded = include
                        ? currentExcluded.filter((id) => id !== subjectId)
                        : Array.from(new Set([...currentExcluded, subjectId]));
                      updateExam(currentExam.id, { excludedSubjectIds: nextExcluded });
                    };

                    const setAllClassSubjects = (includeAll: boolean) => {
                      const classSubIds = new Set(classSubjects.map((s) => s.id));
                      const nextExcluded = includeAll
                        ? currentExcluded.filter((id) => !classSubIds.has(id))
                        : Array.from(new Set([...currentExcluded, ...classSubjects.map((s) => s.id)]));
                      updateExam(currentExam.id, { excludedSubjectIds: nextExcluded });
                      showToast(
                        includeAll
                          ? `Included all ${classSubjects.length} subjects for ${rClass}.`
                          : `Excluded all subjects for ${rClass}.`
                      );
                    };

                    return (
                      <div className="rounded-xl bg-surface-container-low/40 border border-outline-variant/25 overflow-hidden text-xs">
                        <button
                          type="button"
                          aria-expanded={isSubjectInclusionOpen}
                          onClick={() => setIsSubjectInclusionOpen((prev) => !prev)}
                          className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-surface-container-low transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-primary-container block">
                              Step 2A &bull; Exam Subject Customization ({rYear})
                            </span>
                            <h2 className="text-base font-bold text-on-surface">
                              Included Subjects for {rClass}
                            </h2>
                            <p className="text-on-surface-variant text-[11px] mt-0.5">
                              Uncheck skipped subjects. Unchecked subjects are omitted from Routine, Mark Entry, GPA divisor, Tabulation &amp; Marksheets.
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/25 font-mono text-[11px] font-bold text-primary-container">
                              {includedCount} / {classSubjects.length} Active
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-on-surface-variant transition-transform duration-200 ${
                                isSubjectInclusionOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </button>

                        {isSubjectInclusionOpen && (
                          <div className="px-5 pb-5 pt-3 border-t border-outline-variant/20 space-y-3">
                            {classSubjects.length === 0 ? (
                              <div className="p-4 rounded-xl bg-surface-container-low text-on-surface-variant text-center">
                                No curriculum subjects configured for {rClass} yet.
                              </div>
                            ) : (
                              <>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-on-surface-variant">
                            Active for Exam: <strong className="text-primary-container">{includedCount} / {classSubjects.length}</strong> subjects
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setAllClassSubjects(true)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              Include All
                            </button>
                            <button
                              type="button"
                              onClick={() => setAllClassSubjects(false)}
                              className="px-2.5 py-1 rounded-lg bg-red-50 text-red-800 border border-red-200 font-semibold hover:bg-red-100 cursor-pointer"
                            >
                              Exclude All
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {classSubjects.map((sub) => {
                            const isIncluded = !currentExcluded.includes(sub.id);
                            return (
                              <label
                                key={sub.id}
                                className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                  isIncluded
                                    ? 'bg-emerald-50/40 border-emerald-300/60 text-on-surface'
                                    : 'bg-red-50/40 border-red-200 text-on-surface-variant opacity-80'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isIncluded}
                                  onChange={(e) => toggleClassSubject(sub.id, e.target.checked)}
                                  className="w-4 h-4 rounded mt-0.5 text-emerald-700 cursor-pointer"
                                />
                                <div className="min-w-0">
                                  <div className={`font-bold truncate ${!isIncluded ? 'line-through text-red-800' : ''}`}>
                                    {sub.name}
                                  </div>
                                  <div className="text-[10px] font-mono text-on-surface-variant">
                                    Code {sub.code} &bull; {formatSubjectGroupsLabel(sub)}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* Step 2B: Unified Subject-Wise Paper Inspector Matrix & Exam Routine */}
                {(() => {
                  const staffPool = teachingStaff.length > 0 ? teachingStaff : teachers;
                  const currentAssignments = currentExam.examinerAssignments || [];
                  const matrixSubjects = routineSubjectsForClass;
                  const visibleRoutine = (currentExam.examRoutine || []).filter((slot) => {
                    if (slot.className !== rClass) return false;
                    if (effectiveRGroup !== 'All') {
                      const slotSub = subjects.find((s) => s.id === slot.subjectId);
                      if (slotSub && !subjectAppliesToGroup(slotSub, effectiveRGroup)) return false;
                    }
                    if (
                      rSection !== 'Common' &&
                      slot.sectionName &&
                      slot.sectionName !== 'Common' &&
                      slot.sectionName !== rSection
                    ) {
                      return false;
                    }
                    return true;
                  });
                  const classHasGroups = rClassGroups.length > 0;
                  const classSectionPool = rClassSectionPool;
                  const classHasSections = rClassHasSections;

                  return (
                    <div className="rounded-xl bg-surface-container-low/40 border border-outline-variant/25 overflow-hidden text-xs">
                      <button
                        type="button"
                        aria-expanded={isRoutineMatrixOpen}
                        onClick={() => setIsRoutineMatrixOpen((prev) => !prev)}
                        className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-surface-container-low transition-colors cursor-pointer"
                      >
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-secondary block">
                            Step 2B &bull; Unified Routine Schedule &amp; Paper Inspectors
                          </span>
                          <h2 className="text-base font-bold text-on-surface">
                            {rClass}
                            {classHasSections
                              ? ` (${effectiveRSection === 'Common' ? 'All Sections' : `Section ${effectiveRSection}`})`
                              : ''}{' '}
                            — Routine &amp; Examiner Assignment
                          </h2>
                          <p className="text-on-surface-variant text-[11px] mt-0.5">
                            Group defaults to <strong>General</strong> when a class has no groups, and Section selection automatically hides when no sections are configured.
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-3 py-1 rounded-xl bg-white border border-outline-variant/25 font-mono font-bold text-on-surface">
                            {visibleRoutine.length} Routine Slot(s)
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-on-surface-variant transition-transform duration-200 ${
                              isRoutineMatrixOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isRoutineMatrixOpen && (
                        <div className="px-5 pb-5 pt-3 border-t border-outline-variant/20 space-y-5">

                      {/* Subject-Wise Paper Inspector Inline Assignment Matrix */}
                      <div className="overflow-x-auto border border-outline-variant/20 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/20">
                              <th className="py-2.5 px-3 font-semibold">Included Subject</th>
                              <th className="py-2.5 px-3 font-semibold">Group Scope</th>
                              {classHasSections && (
                                <th className="py-2.5 px-3 font-semibold">Section Scope</th>
                              )}
                              <th className="py-2.5 px-3 font-semibold">Paper Inspector (Examiner)</th>
                              <th className="py-2.5 px-3 font-semibold">Entry Deadline</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant/15">
                            {matrixSubjects.length === 0 ? (
                              <tr>
                                <td colSpan={classHasSections ? 6 : 5} className="p-5 text-center text-on-surface-variant">
                                  No active subjects match this Group filter for {rClass}.
                                </td>
                              </tr>
                            ) : (
                              matrixSubjects.flatMap((sub) => {
                                const subApplicableGroups = classHasGroups
                                  ? rClassGroups.filter((g) => subjectAppliesToGroup(sub, g))
                                  : [];
                                const singleLockedGroup: AcademicGroup | 'All' =
                                  subApplicableGroups.length === 1 ? subApplicableGroups[0] : 'All';
                                const canChooseGroupInline =
                                  classHasGroups && subApplicableGroups.length > 1;

                                const subSavedAssignments = currentAssignments.filter((a) => {
                                  if (a.className !== rClass || a.subjectId !== sub.id) return false;
                                  const aGrp = !a.group || a.group === 'General' ? 'All' : a.group;
                                  if (
                                    effectiveRGroup !== 'All' &&
                                    aGrp !== 'All' &&
                                    aGrp !== effectiveRGroup
                                  ) {
                                    return false;
                                  }
                                  if (
                                    rSection !== 'Common' &&
                                    a.sectionName !== 'Common' &&
                                    a.sectionName !== rSection
                                  ) {
                                    return false;
                                  }
                                  return true;
                                });

                                const subExtraKey = `${currentExam.id}:${rClass}:${sub.id}`;
                                const subExtraRows = extraExaminerDrafts[subExtraKey] || [];
                                const canSplitMore =
                                  classSectionPool.length > 1 || subApplicableGroups.length > 1;

                                type MatrixRowEntry =
                                  | {
                                      kind: 'saved';
                                      key: string;
                                      assign: (typeof currentAssignments)[number];
                                      rowGroup: AcademicGroup | 'All';
                                      rowSection: string;
                                    }
                                  | {
                                      kind: 'draft';
                                      key: string;
                                      tempId?: string;
                                      rowGroup: AcademicGroup | 'All';
                                      rowSection: string;
                                    };

                                const rowEntries: MatrixRowEntry[] = [];
                                for (const assign of subSavedAssignments) {
                                  const rawGrp = !assign.group || assign.group === 'General' ? 'All' : assign.group;
                                  rowEntries.push({
                                    kind: 'saved',
                                    key: assign.id,
                                    assign,
                                    rowGroup: canChooseGroupInline ? rawGrp : singleLockedGroup,
                                    rowSection: assign.sectionName || 'Common',
                                  });
                                }
                                if (subSavedAssignments.length === 0) {
                                  const unKey = `${currentExam.id}:${rClass}:${sub.id}`;
                                  const savedUn = inlineUnassignedScopes[unKey];
                                  const defaultGroup: AcademicGroup | 'All' = canChooseGroupInline
                                    ? savedUn?.group || (effectiveRGroup !== 'All' ? effectiveRGroup : 'All')
                                    : singleLockedGroup;
                                  rowEntries.push({
                                    kind: 'draft',
                                    key: `primary-${sub.id}`,
                                    rowGroup: defaultGroup,
                                    rowSection: savedUn?.sectionName || rSection || 'Common',
                                  });
                                }
                                for (const dr of subExtraRows) {
                                  rowEntries.push({
                                    kind: 'draft',
                                    key: dr.tempId,
                                    tempId: dr.tempId,
                                    rowGroup: canChooseGroupInline ? dr.group : singleLockedGroup,
                                    rowSection: dr.sectionName,
                                  });
                                }

                                const handleAddSplitRow = () => {
                                  const usedSections = new Set(rowEntries.map((r) => r.rowSection));
                                  const nextUnusedSec =
                                    classSectionPool.find((sec) => !usedSections.has(sec)) ||
                                    classSectionPool[0] ||
                                    'Common';
                                  const usedGroups = new Set(rowEntries.map((r) => r.rowGroup));
                                  const nextUnusedGrp: AcademicGroup | 'All' = canChooseGroupInline
                                    ? subApplicableGroups.find((g) => !usedGroups.has(g)) || 'All'
                                    : singleLockedGroup;
                                  setExtraExaminerDrafts((prev) => ({
                                    ...prev,
                                    [subExtraKey]: [
                                      ...(prev[subExtraKey] || []),
                                      {
                                        tempId: `tmp-${sub.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                        group: nextUnusedGrp,
                                        sectionName: nextUnusedSec,
                                        deadline: rDeadline || getTodayDateStr(),
                                      },
                                    ],
                                  }));
                                };

                                return rowEntries.map((entry, idx) => {
                                  const rowSections = rClassObj
                                    ? getEffectiveSectionsForClassGroup(
                                        rClassObj,
                                        entry.rowGroup === 'All' ? 'All' : entry.rowGroup
                                      ).filter((s) => s !== 'Common')
                                    : classSectionPool;
                                  const routineMatch = visibleRoutine.find(
                                    (sl) =>
                                      sl.subjectId === sub.id &&
                                      (sl.sectionName === 'Common' ||
                                        !sl.sectionName ||
                                        sl.sectionName === entry.rowSection ||
                                        entry.rowSection === 'Common')
                                  );
                                  const draftKey = `${entry.key}:${entry.rowGroup}:${entry.rowSection}`;
                                  const deadlineVal =
                                    examinerDeadlineDrafts[draftKey] ??
                                    (entry.kind === 'saved' ? entry.assign.deadline : undefined) ??
                                    routineMatch?.entryDeadline ??
                                    getTodayDateStr();

                                  return (
                                    <tr key={entry.key} className="hover:bg-surface-container-low/40">
                                      <td className="py-2.5 px-3">
                                        {idx === 0 ? (
                                          <>
                                            <div className="font-bold text-on-surface">
                                              {sub.name}{' '}
                                              <span className="font-mono text-on-surface-variant font-normal">
                                                ({sub.code})
                                              </span>
                                            </div>
                                            <div className="text-[10px] text-on-surface-variant">
                                              {formatSubjectGroupsLabel(sub)}
                                            </div>
                                          </>
                                        ) : (
                                          <div className="pl-3 text-[11px] font-semibold text-secondary">
                                            ↳ Split rule ({sub.name})
                                          </div>
                                        )}
                                      </td>

                                        <td className="py-2 px-3">
                                          {!classHasGroups ? (
                                            <select
                                              aria-label={`Group scope for ${sub.name}`}
                                              value="General"
                                              disabled
                                              className="w-full min-w-[115px] px-2 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/25 font-semibold text-on-surface-variant"
                                            >
                                              <option value="General">General</option>
                                            </select>
                                          ) : canChooseGroupInline ? (
                                            <select
                                              aria-label={`Group scope for ${sub.name}`}
                                              value={entry.rowGroup}
                                              onChange={(e) => {
                                                const nextGrp = e.target.value as AcademicGroup | 'All';
                                                const resolvedSec = classHasSections ? entry.rowSection : 'Common';
                                                if (entry.kind === 'saved') {
                                                  setExaminerAssignment({
                                                    assignmentId: entry.assign.id,
                                                    examId: currentExam.id,
                                                    className: rClass,
                                                    sectionName: resolvedSec,
                                                    group: nextGrp,
                                                    subjectId: sub.id,
                                                    teacherId: entry.assign.teacherId,
                                                    deadline: deadlineVal,
                                                  });
                                                  showToast(
                                                    `Updated Group scope to ${nextGrp === 'All' ? 'All Groups' : nextGrp} for ${sub.name}.`
                                                  );
                                                } else if (entry.tempId) {
                                                  setExtraExaminerDrafts((prev) => ({
                                                    ...prev,
                                                    [subExtraKey]: (prev[subExtraKey] || []).map((d) =>
                                                      d.tempId === entry.tempId ? { ...d, group: nextGrp } : d
                                                    ),
                                                  }));
                                                } else {
                                                  const unKey = `${currentExam.id}:${rClass}:${sub.id}`;
                                                  setInlineUnassignedScopes((prev) => ({
                                                    ...prev,
                                                    [unKey]: {
                                                      group: nextGrp,
                                                      sectionName: resolvedSec,
                                                    },
                                                  }));
                                                }
                                              }}
                                              className="w-full min-w-[125px] px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold text-on-surface"
                                            >
                                              <option value="All">All Groups (Common)</option>
                                              {subApplicableGroups.map((g) => (
                                                <option key={g} value={g}>
                                                  {g}
                                                </option>
                                              ))}
                                            </select>
                                          ) : (
                                            <select
                                              aria-label={`Group scope for ${sub.name}`}
                                              value={singleLockedGroup === 'All' ? 'General' : singleLockedGroup}
                                              disabled
                                              className="w-full min-w-[115px] px-2 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/25 font-semibold text-on-surface-variant"
                                            >
                                              <option value={singleLockedGroup === 'All' ? 'General' : singleLockedGroup}>
                                                {singleLockedGroup === 'All' ? 'General' : singleLockedGroup}
                                              </option>
                                            </select>
                                          )}
                                        </td>

                                      {classHasSections && (
                                        <td className="py-2 px-3">
                                          <select
                                            aria-label={`Section scope for ${sub.name}`}
                                            value={entry.rowSection}
                                            onChange={(e) => {
                                              const nextSec = e.target.value;
                                              if (entry.kind === 'saved') {
                                                setExaminerAssignment({
                                                  assignmentId: entry.assign.id,
                                                  examId: currentExam.id,
                                                  className: rClass,
                                                  sectionName: nextSec,
                                                  group: entry.rowGroup,
                                                  subjectId: sub.id,
                                                  teacherId: entry.assign.teacherId,
                                                  deadline: deadlineVal,
                                                });
                                                showToast(
                                                  `Updated Section scope to ${nextSec === 'Common' ? 'All Sections' : `Section ${nextSec}`} for ${sub.name}.`
                                                );
                                              } else if (entry.tempId) {
                                                setExtraExaminerDrafts((prev) => ({
                                                  ...prev,
                                                  [subExtraKey]: (prev[subExtraKey] || []).map((d) =>
                                                    d.tempId === entry.tempId ? { ...d, sectionName: nextSec } : d
                                                  ),
                                                }));
                                              } else {
                                                const unKey = `${currentExam.id}:${rClass}:${sub.id}`;
                                                setInlineUnassignedScopes((prev) => ({
                                                  ...prev,
                                                  [unKey]: {
                                                    group: entry.rowGroup,
                                                    sectionName: nextSec,
                                                  },
                                                }));
                                              }
                                            }}
                                            className="w-full min-w-[125px] px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold text-on-surface"
                                          >
                                            <option value="Common">All Sections (Common)</option>
                                            {rowSections.map((sec) => (
                                              <option key={sec} value={sec}>
                                                Section {sec}
                                              </option>
                                            ))}
                                          </select>
                                        </td>
                                      )}

                                      <td className="py-2 px-3">
                                        <select
                                          value={entry.kind === 'saved' ? entry.assign.teacherId : ''}
                                          onChange={(e) => {
                                            const nextTeacherId = e.target.value;
                                            if (!nextTeacherId) {
                                              if (entry.kind === 'saved') {
                                                removeExaminerAssignment(currentExam.id, entry.assign.id);
                                                showToast(`Unassigned examiner for ${sub.name}.`);
                                              }
                                              return;
                                            }
                                            const resolvedSec = classHasSections ? (entry.rowSection || 'Common') : 'Common';
                                            setExaminerAssignment({
                                              assignmentId: entry.kind === 'saved' ? entry.assign.id : undefined,
                                              examId: currentExam.id,
                                              className: rClass,
                                              sectionName: resolvedSec,
                                              group: classHasGroups ? entry.rowGroup : 'All',
                                              subjectId: sub.id,
                                              teacherId: nextTeacherId,
                                              deadline: deadlineVal,
                                            });
                                            if (entry.kind === 'draft' && entry.tempId) {
                                              const removedTempId = entry.tempId;
                                              setExtraExaminerDrafts((prev) => ({
                                                ...prev,
                                                [subExtraKey]: (prev[subExtraKey] || []).filter(
                                                  (d) => d.tempId !== removedTempId
                                                ),
                                              }));
                                            }
                                            const tName =
                                              staffPool.find((t) => t.id === nextTeacherId)?.name || 'Faculty';
                                            showToast(
                                              `Assigned ${tName} to ${sub.name} (${rClass}${
                                                classHasSections
                                                  ? ` · ${resolvedSec === 'Common' ? 'All Sec' : `Sec ${resolvedSec}`}`
                                                  : ''
                                              }).`
                                            );
                                          }}
                                          className="w-full min-w-[175px] px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold text-secondary"
                                        >
                                          <option value="">-- Unassigned --</option>
                                          {staffPool.map((t) => (
                                            <option key={t.id} value={t.id}>
                                              {t.name} ({t.designation || 'Teacher'})
                                            </option>
                                          ))}
                                        </select>
                                      </td>

                                      <td className="py-2 px-3">
                                        <input
                                          type="date"
                                          value={deadlineVal}
                                          onChange={(e) => {
                                            const nextDate = e.target.value;
                                            setExaminerDeadlineDrafts((prev) => ({
                                              ...prev,
                                              [draftKey]: nextDate,
                                            }));
                                            if (entry.kind === 'saved') {
                                              setExaminerAssignment({
                                                assignmentId: entry.assign.id,
                                                examId: currentExam.id,
                                                className: rClass,
                                                sectionName: entry.rowSection,
                                                group: entry.rowGroup,
                                                subjectId: sub.id,
                                                teacherId: entry.assign.teacherId,
                                                deadline: nextDate,
                                              });
                                              showToast(`Updated entry deadline for ${sub.name}.`);
                                            }
                                          }}
                                          className="px-2 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono text-[11px]"
                                        />
                                      </td>

                                      <td className="py-2 px-3 text-right whitespace-nowrap space-x-1">
                                        {idx === 0 && (
                                          routineMatch ? (
                                            <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px] font-bold">
                                              {formatDateDDMMYYYY(routineMatch.date)}
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setRSubjectId(sub.id);
                                                if (entry.rowSection) setRSection(entry.rowSection);
                                                if (entry.kind === 'saved' && entry.assign.teacherId) {
                                                  setRTeacherId(entry.assign.teacherId);
                                                }
                                                setRDeadline(deadlineVal);
                                              }}
                                              className="px-2 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high font-semibold text-[11px] cursor-pointer"
                                            >
                                              Slot
                                            </button>
                                          )
                                        )}
                                        {idx === 0 && canSplitMore && entry.kind === 'saved' && (
                                          <button
                                            type="button"
                                            onClick={handleAddSplitRow}
                                            title="Assign another teacher for a different section or group"
                                            className="px-2 py-1 rounded-lg bg-secondary/10 text-secondary hover:bg-secondary/20 font-bold text-[11px] cursor-pointer"
                                          >
                                            + Split
                                          </button>
                                        )}
                                        {entry.kind === 'saved' && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              removeExaminerAssignment(currentExam.id, entry.assign.id);
                                              showToast(`Unassigned examiner for ${sub.name}.`);
                                            }}
                                            className="px-2 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 font-semibold text-[11px] cursor-pointer"
                                          >
                                            Clear
                                          </button>
                                        )}
                                        {entry.kind === 'draft' && entry.tempId && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const removedTempId = entry.tempId;
                                              setExtraExaminerDrafts((prev) => ({
                                                ...prev,
                                                [subExtraKey]: (prev[subExtraKey] || []).filter(
                                                  (d) => d.tempId !== removedTempId
                                                ),
                                              }));
                                            }}
                                            className="px-2 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high font-semibold text-[11px] cursor-pointer"
                                          >
                                            Remove
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                });
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Add Exam Routine Slot Form (Pre-bound to queried Class with Inline Group & conditional Section) */}
                      <form
                        onSubmit={handleAddRoutineItem}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant/20"
                      >
                        <div>
                          <label className="block font-semibold mb-1">Exam Date</label>
                          <input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono" />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Time Slot</label>
                          <input type="text" value={rTime} onChange={(e) => setRTime(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono" />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Group</label>
                          {!classHasGroups ? (
                            <select
                              value="General"
                              disabled
                              className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container border border-outline-variant/25 font-semibold text-on-surface-variant"
                            >
                              <option value="General">General</option>
                            </select>
                          ) : (
                            <select
                              value={effectiveRGroup}
                              onChange={(e) => {
                                const nextGrp = e.target.value as 'All' | AcademicGroup;
                                setRGroup(nextGrp);
                                const firstSub = subjects.find(
                                  (s) =>
                                    s.classLevel === rClass &&
                                    (nextGrp === 'All' || subjectAppliesToGroup(s, nextGrp))
                                );
                                if (firstSub) setRSubjectId(firstSub.id);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                            >
                              <option value="All">General / All Groups</option>
                              {rClassGroups.map((grp) => (
                                <option key={grp} value={grp}>
                                  {grp}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        {classHasSections && (
                          <div>
                            <label className="block font-semibold mb-1">Section</label>
                            <select
                              value={rSection}
                              onChange={(e) => setRSection(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                            >
                              <option value="Common">All Sections (Combined)</option>
                              {classSectionPool.map((sec) => (
                                <option key={sec} value={sec}>
                                  Section {sec}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="block font-semibold mb-1">Subject ({rClass})</label>
                          <select
                            value={effectiveRSubjectId}
                            onChange={(e) => setRSubjectId(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                          >
                            {routineSubjectsForClass.length === 0 ? (
                              <option value="">No subjects match filter</option>
                            ) : (
                              routineSubjectsForClass.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.code}) &bull; {formatSubjectGroupsLabel(s)}
                                </option>
                              ))
                            )}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Assigned Inspector Teacher</label>
                          <select value={rTeacherId} onChange={(e) => setRTeacherId(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold text-secondary">
                            {staffPool.map((t) => (
                              <option key={t.id} value={t.id}>{t.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Marks Entry Deadline</label>
                          <input type="date" value={rDeadline} onChange={(e) => setRDeadline(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono" />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Room / Hall (Optional)</label>
                          <input type="text" placeholder="e.g. Hall 2" value={rRoom} onChange={(e) => setRRoom(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30" />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                          <button type="submit" className="px-5 py-2 rounded-lg bg-secondary text-on-secondary font-bold cursor-pointer">
                            + Add Exam Slot to {rClass} Routine
                          </button>
                        </div>
                      </form>

                      {/* Filtered Routine Slots Table (Strictly scoped to rClass) */}
                      <div className="overflow-x-auto border border-outline-variant/20 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-surface-container-low text-on-surface-variant">
                              <th className="py-2.5 px-3 font-semibold">Date &amp; Time</th>
                              <th className="py-2.5 px-3 font-semibold">Subject &amp; Track</th>
                              <th className="py-2.5 px-3 font-semibold">Room</th>
                              <th className="py-2.5 px-3 font-semibold">Inspector Teacher</th>
                              <th className="py-2.5 px-3 font-semibold">Entry Deadline</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Manage</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant/15">
                            {visibleRoutine.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-6 text-center text-on-surface-variant">
                                  No routine slots scheduled for {rClass}
                                  {effectiveRGroup !== 'All' ? ` (${effectiveRGroup})` : ''} yet. Add a slot above.
                                </td>
                              </tr>
                            ) : (
                              visibleRoutine.map((slot) => {
                                const inspector = teachers.find((t) => t.id === slot.inspectorTeacherId);
                                const slotSub = subjects.find((s) => s.id === slot.subjectId);
                                const slotGroupLabel = slotSub
                                  ? formatSubjectGroupsLabel(slotSub)
                                  : slot.group === 'General' || !slot.group
                                  ? 'Combined (General)'
                                  : slot.group;
                                return (
                                  <tr key={slot.id} className="hover:bg-surface-container-low/40">
                                    <td className="py-2.5 px-3 font-mono tabular-nums">
                                      <div className="font-bold">{formatDateDDMMYYYY(slot.date)}</div>
                                      <div className="text-[10px] text-on-surface-variant">{slot.time}</div>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <div className="font-semibold flex flex-wrap items-center gap-1.5">
                                        <span>{slot.subjectName}</span>
                                        <span className="px-1.5 py-0.5 rounded bg-secondary/10 text-secondary text-[10px] font-bold">
                                          {slotGroupLabel}
                                        </span>
                                        {slot.sectionName && slot.sectionName !== 'Common' && (
                                          <span className="px-1.5 py-0.5 rounded bg-primary-fixed/40 text-primary-container text-[10px] font-bold">
                                            Sec {slot.sectionName}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-on-surface-variant">{slot.className}</div>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      {slot.room?.trim() ? slot.room : <span className="text-on-surface-variant italic">—</span>}
                                    </td>
                                    <td className="py-2.5 px-3 font-semibold text-secondary">
                                      {inspector?.name || 'Assigned Faculty'}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-primary-container font-semibold">
                                      {formatDateDDMMYYYY(slot.entryDeadline)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingRoutineItem({
                                            ...slot,
                                            sectionName: slot.sectionName || 'Common',
                                          });
                                          setEditingRoutineOriginalSlot({
                                            className: slot.className,
                                            sectionName: slot.sectionName || 'Common',
                                            group: slot.group,
                                            subjectId: slot.subjectId,
                                          });
                                          setEditingRoutineGroup(
                                            slot.group && slot.group !== 'General' ? slot.group : 'All'
                                          );
                                        }}
                                        className="p-1 text-secondary hover:bg-secondary/10 rounded cursor-pointer mr-1"
                                        title="Edit Routine Item & Paper Inspector"
                                      >
                                        <span className="material-symbols-outlined text-[16px]">edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveRoutineItem(slot.id)}
                                        className="p-1 text-error hover:bg-error-container/20 rounded cursor-pointer"
                                        title="Delete Routine Item"
                                      >
                                        <span className="material-symbols-outlined text-[16px]">delete</span>
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}
              </div>
            )}
          </div>

          {editingRoutineItem && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-outline-variant/30 space-y-4 text-xs">
                <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
                  <div>
                    <h3 className="text-sm font-bold text-on-surface">
                      Edit Examination Routine &amp; Inspector Assignment
                    </h3>
                    <p className="text-[11px] text-on-surface-variant">
                      Changes sync across Admin, Teacher, and Student portals immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRoutineItem(null);
                      setEditingRoutineOriginalSlot(null);
                    }}
                    className="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                {(() => {
                  const editClsObj = findAcademicClassForContext(
                    academicClasses,
                    editingRoutineItem.className,
                    currentExam?.academicYear || defaultSessionYear,
                    instituteRules
                  );
                  const editClassGroups = getClassSelectableGroups(editClsObj);
                  const effectiveEditGroup: 'All' | AcademicGroup =
                    editClassGroups.length > 0 &&
                    editingRoutineGroup !== 'All' &&
                    editClassGroups.includes(editingRoutineGroup)
                      ? editingRoutineGroup
                      : 'All';
                  const editSections = getEffectiveSectionsForClassGroup(
                    editClsObj,
                    effectiveEditGroup === 'All' ? 'All' : effectiveEditGroup
                  );
                  const editSectionOptions = Array.from(
                    new Set([
                      'Common',
                      ...editSections,
                      ...(editingRoutineItem.sectionName ? [editingRoutineItem.sectionName] : []),
                    ])
                  );
                  const editClassHasSections = Boolean(
                    editClsObj &&
                      editClsObj.hasSections !== false &&
                      editSections.some((sec) => sec !== 'Common')
                  );
                  const editFilteredSubjects = sortSubjectsByOrder(
                    subjects.filter(
                      (s) =>
                        s.classLevel === editingRoutineItem.className &&
                        (effectiveEditGroup === 'All' ||
                          subjectAppliesToGroup(s, effectiveEditGroup))
                    )
                  );
                  const staffPool = teachingStaff.length > 0 ? teachingStaff : teachers;

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Class Level
                        </label>
                        <select
                          value={editingRoutineItem.className}
                          onChange={(e) => {
                            const nextCls = e.target.value;
                            const nextClsObj = findAcademicClassForContext(
                              academicClasses,
                              nextCls,
                              currentExam?.academicYear || defaultSessionYear,
                              instituteRules
                            );
                            const nextHasGroups = getClassSelectableGroups(nextClsObj).length > 0;
                            const classSubs = sortSubjectsByOrder(
                              subjects.filter((s) => s.classLevel === nextCls)
                            );
                            const nextSub = classSubs[0];
                            setEditingRoutineGroup('All');
                            setEditingRoutineItem({
                              ...editingRoutineItem,
                              className: nextCls,
                              sectionName: 'Common',
                              subjectId: nextSub?.id || editingRoutineItem.subjectId,
                              subjectName: nextSub?.name || editingRoutineItem.subjectName,
                              group: nextHasGroups ? nextSub?.group : 'General',
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                        >
                          {visibleClasses.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Group
                        </label>
                        {editClassGroups.length === 0 ? (
                          <select
                            value="General"
                            disabled
                            className="w-full px-3 py-2 rounded-xl bg-surface-container border border-outline-variant/25 font-semibold text-on-surface-variant"
                          >
                            <option value="General">General</option>
                          </select>
                        ) : (
                          <select
                            value={effectiveEditGroup}
                            onChange={(e) => {
                              const nextGrp = e.target.value as 'All' | AcademicGroup;
                              setEditingRoutineGroup(nextGrp);
                              const matchingSubs = sortSubjectsByOrder(
                                subjects.filter(
                                  (s) =>
                                    s.classLevel === editingRoutineItem.className &&
                                    (nextGrp === 'All' || subjectAppliesToGroup(s, nextGrp))
                                )
                              );
                              if (
                                matchingSubs.length > 0 &&
                                !matchingSubs.some((s) => s.id === editingRoutineItem.subjectId)
                              ) {
                                setEditingRoutineItem({
                                  ...editingRoutineItem,
                                  subjectId: matchingSubs[0].id,
                                  subjectName: matchingSubs[0].name,
                                  group: nextGrp === 'All' ? matchingSubs[0].group : nextGrp,
                                });
                              } else {
                                setEditingRoutineItem({
                                  ...editingRoutineItem,
                                  group: nextGrp === 'All' ? 'General' : nextGrp,
                                });
                              }
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                          >
                            <option value="All">All Groups / Combined</option>
                            {editClassGroups.map((grp) => (
                              <option key={grp} value={grp}>
                                {grp}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {editClassHasSections && (
                        <div>
                          <label className="block font-semibold text-on-surface-variant mb-1">
                            Section Scope
                          </label>
                          <select
                            value={editingRoutineItem.sectionName || 'Common'}
                            onChange={(e) =>
                              setEditingRoutineItem({
                                ...editingRoutineItem,
                                sectionName: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                          >
                            {editSectionOptions.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec === 'Common' ? 'Combined (All Sections)' : `Section ${sec}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Subject
                        </label>
                        <select
                          value={editingRoutineItem.subjectId}
                          onChange={(e) => {
                            const subObj = subjects.find((s) => s.id === e.target.value);
                            setEditingRoutineItem({
                              ...editingRoutineItem,
                              subjectId: e.target.value,
                              subjectName: subObj?.name || editingRoutineItem.subjectName,
                              group: subObj?.group,
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-primary-container"
                        >
                          {editFilteredSubjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.code})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Exam Date
                        </label>
                        <input
                          type="date"
                          value={editingRoutineItem.date}
                          onChange={(e) =>
                            setEditingRoutineItem({ ...editingRoutineItem, date: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold font-mono"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Exam Time
                        </label>
                        <input
                          type="text"
                          value={editingRoutineItem.time}
                          onChange={(e) =>
                            setEditingRoutineItem({ ...editingRoutineItem, time: e.target.value })
                          }
                          placeholder="09:00 AM - 12:00 PM"
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Room No
                        </label>
                        <input
                          type="text"
                          value={editingRoutineItem.room || ''}
                          onChange={(e) =>
                            setEditingRoutineItem({ ...editingRoutineItem, room: e.target.value })
                          }
                          placeholder="e.g. Room 204"
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Marks Entry Deadline
                        </label>
                        <input
                          type="date"
                          value={editingRoutineItem.entryDeadline}
                          onChange={(e) =>
                            setEditingRoutineItem({
                              ...editingRoutineItem,
                              entryDeadline: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono text-primary-container font-bold"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-on-surface-variant mb-1">
                          Paper Inspector / Examiner
                        </label>
                        <select
                          value={editingRoutineItem.inspectorTeacherId}
                          onChange={(e) =>
                            setEditingRoutineItem({
                              ...editingRoutineItem,
                              inspectorTeacherId: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-secondary"
                        >
                          {staffPool.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.designation || 'Teacher'})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant/20">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRoutineItem(null);
                      setEditingRoutineOriginalSlot(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEditedRoutineItem}
                    className="px-4 py-2 rounded-xl bg-secondary text-on-secondary font-bold hover:bg-secondary/90 cursor-pointer shadow-xs"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: QUERY-FIRST BULK ELECTIVE & 4TH SUBJECT REGISTRATION */}
      {subTab === 'registration-examiners' && (
        <div className="space-y-6">
          {(() => {
            const regClsObj = regClass
              ? findAcademicClassForContext(
                  academicClasses,
                  regClass,
                  regYear !== 'ALL' ? regYear : defaultSessionYear,
                  instituteRules
                )
              : undefined;
            const regClassGroups = getClassSelectableGroups(regClsObj);
            const effRegGroup: 'All' | AcademicGroup =
              regGroup !== 'All' && regClassGroups.includes(regGroup) ? regGroup : 'All';
            const regSections = regClsObj
              ? getEffectiveSectionsForClassGroup(regClsObj, effRegGroup)
              : [];
            const effRegSection =
              regSection === 'ALL' || regSections.includes(regSection)
                ? regSection
                : 'ALL';

            const qReg = regSearch.trim().toLowerCase();
            const cohortStudents = !regClass
              ? []
              : students.filter((s) => {
                  if (s.status !== 'Active') return false;
                  if (s.className !== regClass) return false;
                  if (regYear && regYear !== 'ALL' && s.batchCycle && s.batchCycle !== regYear) {
                    return false;
                  }
                  if (effRegGroup !== 'All' && s.group !== effRegGroup) return false;
                  if (effRegSection !== 'ALL' && s.sectionName !== effRegSection) return false;
                  if (regGender !== 'All' && (s.gender || 'Male') !== regGender) return false;
                  if (
                    qReg &&
                    !s.fullName.toLowerCase().includes(qReg) &&
                    !(s.systemId || '').toLowerCase().includes(qReg) &&
                    !String(s.rollNumber).includes(qReg)
                  ) {
                    return false;
                  }
                  return true;
                });

            const bulkFourthCandidates = sortSubjectsByOrder(
              regClass
                ? subjects.filter(
                    (s) =>
                      s.classLevel === regClass &&
                      s.canBeFourthSubject &&
                      (effRegGroup === 'All' || subjectAppliesToGroup(s, effRegGroup)) &&
                      (regGender !== 'Male' || s.genderRestriction !== 'Female')
                  )
                : []
            );

            const getRowSelection = (stu: (typeof students)[number]) =>
              draftSelections[stu.id] || {
                electiveSubjectIds: stu.electiveSubjectIds || [],
                optionalFourthSubjectId: stu.optionalFourthSubjectId || '',
              };

            const handleApplyBulkFourth = () => {
              if (!bulkFourthSubId) return;
              const targetSub = subjects.find((s) => s.id === bulkFourthSubId);
              if (!targetSub) return;
              const nextDrafts = { ...draftSelections };
              let appliedCount = 0;
              for (const stu of cohortStudents) {
                if (
                  subjectAppliesToGroup(targetSub, stu.group) &&
                  isStudentGenderEligibleForSubject(targetSub, stu.gender)
                ) {
                  const cur = nextDrafts[stu.id] || {
                    electiveSubjectIds: stu.electiveSubjectIds || [],
                    optionalFourthSubjectId: stu.optionalFourthSubjectId || '',
                  };
                  nextDrafts[stu.id] = {
                    electiveSubjectIds: cur.electiveSubjectIds.filter((id) => id !== bulkFourthSubId),
                    optionalFourthSubjectId: bulkFourthSubId,
                  };
                  appliedCount++;
                }
              }
              setDraftSelections(nextDrafts);
              showToast(`Staged "${targetSub.name}" as 4th Subject for ${appliedCount} eligible candidate(s). Click Save Subject Registrations to commit.`);
            };

            const handleSaveBulkSubjects = () => {
              const payload = cohortStudents.map((stu) => {
                const sel = getRowSelection(stu);
                return {
                  studentId: stu.id,
                  electiveSubjectIds: sel.electiveSubjectIds,
                  optionalFourthSubjectId: sel.optionalFourthSubjectId,
                };
              });
              bulkUpdateStudentSubjects(payload);
              showToast(`Saved elective & 4th subject registrations for ${payload.length} student(s).`);
            };

            return (
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-5 text-xs">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-outline-variant/15 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-on-surface">
                      Bulk Elective &amp; 4th Subject Registration {regClass ? `(${regClass})` : ''}
                    </h2>
                    <p className="text-on-surface-variant mt-0.5">
                      Query by Academic Year and Class to load students cleanly. Compulsory &amp; faith subjects route automatically by Class, Group, and Religion.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {regClass && (
                      <button
                        type="button"
                        onClick={() => {
                          setRegClass('');
                          setRegGroup('All');
                          setRegSection('ALL');
                          setRegSearch('');
                        }}
                        className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 font-semibold cursor-pointer"
                      >
                        Reset Query
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSaveBulkSubjects}
                      disabled={!regClass || cohortStudents.length === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary font-bold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">save</span>
                      Save Subject Registrations
                    </button>
                  </div>
                </div>

                {/* Query-First Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="block font-semibold text-on-surface-variant uppercase mb-1">Year</label>
                    <select
                      value={regYear}
                      onChange={(e) => setRegYear(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
                    >
                      <option value="ALL">All Years</option>
                      {instituteSessions.map((sess) => (
                        <option key={sess.year} value={sess.year}>
                          {sess.year}
                          {sess.isCurrent ? ' (Active)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant uppercase mb-1">Class *</label>
                    <select
                      value={regClass}
                      onChange={(e) => {
                        setRegClass(e.target.value);
                        setRegGroup('All');
                        setRegSection('ALL');
                        setBulkFourthSubId('');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-primary-container"
                    >
                      <option value="">-- Select Class --</option>
                      {visibleClasses.map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  {regClassGroups.length > 0 && (
                    <div>
                      <label className="block font-semibold text-on-surface-variant uppercase mb-1">Group</label>
                      <select
                        value={effRegGroup}
                        onChange={(e) => {
                          setRegGroup(e.target.value as 'All' | AcademicGroup);
                          setRegSection('ALL');
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                      >
                        <option value="All">All Groups</option>
                        {regClassGroups.map((grp) => (
                          <option key={grp} value={grp}>{grp}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block font-semibold text-on-surface-variant uppercase mb-1">Section</label>
                    <select
                      value={effRegSection}
                      disabled={!regClass}
                      onChange={(e) => setRegSection(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold disabled:opacity-50"
                    >
                      <option value="ALL">All Sections</option>
                      {regSections.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec === 'Common' ? 'Combined' : `Section ${sec}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant uppercase mb-1">Gender</label>
                    <select
                      value={regGender}
                      disabled={!regClass}
                      onChange={(e) => setRegGender(e.target.value as 'All' | 'Male' | 'Female')}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold disabled:opacity-50"
                    >
                      <option value="All">All Students</option>
                      <option value="Female">Female Only</option>
                      <option value="Male">Male Only</option>
                    </select>
                  </div>
                  <div className={regClassGroups.length > 0 ? '' : 'lg:col-span-2'}>
                    <label className="block font-semibold text-on-surface-variant uppercase mb-1">Search Roll / Name</label>
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 absolute left-3 text-on-surface-variant" />
                      <input
                        type="text"
                        disabled={!regClass}
                        placeholder="Roll #, Name or ID..."
                        value={regSearch}
                        onChange={(e) => setRegSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>

                {!regClass ? (
                  <div className="rounded-2xl bg-surface-container-low/50 border border-dashed border-outline-variant/40 p-10 text-center space-y-3">
                    <div className="w-11 h-11 rounded-2xl bg-primary-fixed/40 text-primary-container flex items-center justify-center mx-auto">
                      <Filter className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-bold text-on-surface">
                      Select Academic Year &amp; Class to Load Student Registration Roster
                    </h3>
                    <p className="text-on-surface-variant max-w-md mx-auto">
                      To keep large 100–200+ student cohorts fast and clean, student rows only render after querying a specific Class. Paper Inspectors are configured in Tab 1 (Step 2B).
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      {visibleClasses.map((c) => {
                        const count = students.filter(
                          (s) => s.status === 'Active' && s.className === c.name
                        ).length;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setRegClass(c.name);
                              setRegGroup('All');
                              setRegSection('ALL');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-primary-fixed/30 border border-outline-variant/30 font-semibold cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <span>{c.name}</span>
                            <span className="font-mono text-[10px] text-on-surface-variant">({count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Batch-Assign & Roll-Range Assignment Bar */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 items-end">
                      <div className="lg:col-span-5">
                        <label className="block font-semibold text-on-surface-variant uppercase mb-1">
                          Batch-Assign Optional 4th Subject ({cohortStudents.length} shown)
                        </label>
                        <div className="flex gap-2">
                          <select
                            value={bulkFourthSubId}
                            onChange={(e) => setBulkFourthSubId(e.target.value)}
                            className="flex-1 px-3 py-2 rounded-xl bg-white border border-outline-variant/30 font-semibold"
                          >
                            <option value="">Choose 4th subject...</option>
                            {bulkFourthCandidates.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.name} ({sub.code}){sub.genderRestriction === 'Female' ? ' · Female Only' : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!bulkFourthSubId || cohortStudents.length === 0}
                            onClick={handleApplyBulkFourth}
                            className="px-3.5 py-2 rounded-xl bg-secondary text-on-secondary font-bold disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            Apply All
                          </button>
                        </div>
                      </div>
                      <div className="lg:col-span-7 flex flex-wrap items-center justify-end gap-2">
                        <span className="font-semibold text-on-surface">Roll-Range:</span>
                        <input
                          type="text"
                          placeholder="e.g. 1-25 or 2, 7, 14"
                          value={rollRangeInput}
                          onChange={(e) => setRollRangeInput(e.target.value)}
                          className="px-3 py-2 rounded-lg bg-white border border-outline-variant/30 text-xs font-mono w-44"
                        />
                        <button
                          type="button"
                          disabled={!bulkFourthSubId || !rollRangeInput.trim()}
                          onClick={() => {
                            if (!bulkFourthSubId || !rollRangeInput.trim()) return;
                            const targetSub = subjects.find((s) => s.id === bulkFourthSubId);
                            if (!targetSub) return;
                            const matchedRolls = new Set<number>();
                            const parts = rollRangeInput.split(',');
                            for (const p of parts) {
                              const trimmed = p.trim();
                              if (trimmed.includes('-')) {
                                const [startStr, endStr] = trimmed.split('-');
                                const start = parseInt(startStr, 10);
                                const end = parseInt(endStr, 10);
                                if (!Number.isNaN(start) && !Number.isNaN(end)) {
                                  for (let r = Math.min(start, end); r <= Math.max(start, end); r++) {
                                    matchedRolls.add(r);
                                  }
                                }
                              } else {
                                const r = parseInt(trimmed, 10);
                                if (!Number.isNaN(r)) matchedRolls.add(r);
                              }
                            }
                            const nextDrafts = { ...draftSelections };
                            let count = 0;
                            for (const stu of cohortStudents) {
                              if (matchedRolls.has(stu.rollNumber)) {
                                if (
                                  subjectAppliesToGroup(targetSub, stu.group) &&
                                  isStudentGenderEligibleForSubject(targetSub, stu.gender)
                                ) {
                                  const cur = nextDrafts[stu.id] || {
                                    electiveSubjectIds: stu.electiveSubjectIds || [],
                                    optionalFourthSubjectId: stu.optionalFourthSubjectId || '',
                                  };
                                  nextDrafts[stu.id] = {
                                    electiveSubjectIds: cur.electiveSubjectIds.filter((id) => id !== bulkFourthSubId),
                                    optionalFourthSubjectId: bulkFourthSubId,
                                  };
                                  count++;
                                }
                              }
                            }
                            setDraftSelections(nextDrafts);
                            showToast(`Assigned 4th subject "${targetSub.name}" to ${count} student(s) by roll range. Click Save Subject Registrations.`);
                          }}
                          className="px-3.5 py-2 rounded-lg bg-secondary text-on-secondary font-bold disabled:opacity-50 cursor-pointer"
                        >
                          Assign by Roll Range
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextDrafts = { ...draftSelections };
                            for (const stu of cohortStudents) {
                              const cur = nextDrafts[stu.id] || {
                                electiveSubjectIds: stu.electiveSubjectIds || [],
                                optionalFourthSubjectId: stu.optionalFourthSubjectId || '',
                              };
                              nextDrafts[stu.id] = { ...cur, optionalFourthSubjectId: '' };
                            }
                            setDraftSelections(nextDrafts);
                            showToast('Cleared 4th subject for filtered cohort. Click Save Subject Registrations.');
                          }}
                          className="px-3 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-semibold cursor-pointer"
                        >
                          Clear 4th Subject
                        </button>
                      </div>
                    </div>

                    {/* Registration Matrix Table */}
                    <div className="overflow-x-auto rounded-xl border border-outline-variant/20">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/20">
                            <th className="py-2.5 px-3 font-semibold">Roll / Student</th>
                            <th className="py-2.5 px-3 font-semibold">Group · Faith · Gender</th>
                            <th className="py-2.5 px-3 font-semibold">Auto-Routed Compulsory</th>
                            <th className="py-2.5 px-3 font-semibold">Main Group Electives</th>
                            <th className="py-2.5 px-3 font-semibold">Optional 4th Subject</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/15">
                          {cohortStudents.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="p-6 text-center text-on-surface-variant">
                                No active students match this Class / Year / Filter.
                              </td>
                            </tr>
                          ) : (
                            cohortStudents.map((stu) => {
                              const rowSel = getRowSelection(stu);
                              const autoSubs = sortSubjectsByOrder(
                                getAutoRoutedSubjectsForStudent(subjects, stu)
                              );
                              const mainPool = sortSubjectsByOrder(
                                subjects.filter(
                                  (s) =>
                                    s.classLevel === stu.className &&
                                    !s.isCompulsory &&
                                    !s.excludeFromGpa &&
                                    !s.religionRestriction &&
                                    subjectAppliesToGroup(s, stu.group) &&
                                    isStudentGenderEligibleForSubject(s, stu.gender) &&
                                    s.id !== rowSel.optionalFourthSubjectId
                                )
                              );
                              const fourthPool = sortSubjectsByOrder(
                                subjects.filter(
                                  (s) =>
                                    s.classLevel === stu.className &&
                                    s.canBeFourthSubject &&
                                    subjectAppliesToGroup(s, stu.group) &&
                                    isStudentGenderEligibleForSubject(s, stu.gender)
                                )
                              );

                              return (
                                <tr key={stu.id} className="hover:bg-surface-container-low/40 align-top">
                                  <td className="py-2.5 px-3">
                                    <div className="font-mono font-bold text-on-surface tabular-nums">
                                      #{stu.rollNumber} · {stu.fullName}
                                    </div>
                                    <div className="text-[10px] font-mono text-on-surface-variant">{stu.systemId}</div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-semibold text-on-surface">{stu.group}</div>
                                    <div className="text-[10px] text-on-surface-variant">
                                      {stu.religionGroup} · {stu.gender || 'Male'}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="font-mono font-semibold text-emerald-800">
                                      {autoSubs.length} auto-routed
                                    </span>
                                    <div className="text-[10px] text-on-surface-variant truncate max-w-[190px]">
                                      {autoSubs.map((a) => a.code).join(', ')}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    {mainPool.length === 0 ? (
                                      <span className="text-on-surface-variant italic">None</span>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5 max-w-[280px]">
                                        {mainPool.map((sub) => {
                                          const checked = rowSel.electiveSubjectIds.includes(sub.id);
                                          return (
                                            <label
                                              key={sub.id}
                                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                                                checked
                                                  ? 'bg-primary-container text-on-primary border-primary-container'
                                                  : 'bg-white text-on-surface border-outline-variant/30'
                                              }`}
                                            >
                                              <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={(e) => {
                                                  const nextElec = e.target.checked
                                                    ? Array.from(new Set([...rowSel.electiveSubjectIds, sub.id]))
                                                    : rowSel.electiveSubjectIds.filter((id) => id !== sub.id);
                                                  setDraftSelections({
                                                    ...draftSelections,
                                                    [stu.id]: {
                                                      ...rowSel,
                                                      electiveSubjectIds: nextElec,
                                                    },
                                                  });
                                                }}
                                              />
                                              <span>{sub.name} ({sub.code})</span>
                                            </label>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <select
                                      value={rowSel.optionalFourthSubjectId}
                                      onChange={(e) => {
                                        const nextFourth = e.target.value;
                                        setDraftSelections({
                                          ...draftSelections,
                                          [stu.id]: {
                                            electiveSubjectIds: rowSel.electiveSubjectIds.filter(
                                              (id) => id !== nextFourth
                                            ),
                                            optionalFourthSubjectId: nextFourth,
                                          },
                                        });
                                      }}
                                      className="w-full min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs font-semibold"
                                    >
                                      <option value="">None</option>
                                      {fourthPool.map((sub) => (
                                        <option key={sub.id} value={sub.id}>
                                          {sub.name} ({sub.code})
                                          {sub.genderRestriction === 'Female' ? ' · Female Only' : ''}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* SUB-TAB 3: QUERY-FIRST MARK ENTRY ROSTER & EXCEL BULK ENTRY */}
      {subTab === 'mark-entry' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/15 pb-3">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  Mark Entry Roster &amp; Excel Bulk Upload
                </h2>
                <p className="text-[11px] text-on-surface-variant">
                  Query Academic Year, Class, Section, and Subject to load the entry roster or download/upload subject-wise Excel sheets.
                </p>
              </div>
              {(effectiveMarkClass || effectiveMarkSection || selectedSubjectId) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClass('');
                    setSelectedMarkGroup('All');
                    setSelectedSection('');
                    setSelectedSubjectId('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-semibold cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  Year
                </label>
                <select
                  value={markYear}
                  onChange={(e) => setMarkYear(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-mono font-semibold"
                >
                  <option value="ALL">All Years</option>
                  {instituteSessions.map((sess) => (
                    <option key={sess.year} value={sess.year}>
                      {sess.year}
                      {sess.isCurrent ? ' (Active)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  Class *
                </label>
                <select
                  value={effectiveMarkClass}
                  onChange={(e) => {
                    const nextCls = e.target.value;
                    setSelectedClass(nextCls);
                    setSelectedMarkGroup('All');
                    setSelectedSection('');
                    setSelectedSubjectId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-primary-container"
                >
                  <option value="">-- Select Class --</option>
                  {markEntryClasses.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              {markEntryGroups.length > 0 && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                    Group Track
                  </label>
                  <select
                    value={effectiveMarkGroup}
                    disabled={!effectiveMarkClass}
                    onChange={(e) => {
                      const nextGrp = e.target.value as 'All' | AcademicGroup;
                      setSelectedMarkGroup(nextGrp);
                      setSelectedSection('');
                      setSelectedSubjectId('');
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold disabled:opacity-50"
                  >
                    <option value="All">All Groups / Combined</option>
                    {markEntryGroups.map((grp) => (
                      <option key={grp} value={grp}>
                        {grp}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={markEntryGroups.length > 0 ? 'md:col-span-3' : 'md:col-span-4'}>
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  Cohort / Section *
                </label>
                {effectiveMarkClass && isSingleBatchCohort(markEntrySections) ? (
                  <div className="px-3.5 py-2 rounded-xl bg-secondary-fixed/50 border border-outline-variant/25 text-xs font-bold text-on-secondary-container">
                    {formatGroupSectionDisplay(
                      effectiveMarkGroup === 'All' ? currentSubject?.group : effectiveMarkGroup,
                      markEntrySections[0] || 'Common'
                    )}
                  </div>
                ) : (
                  <select
                    value={effectiveMarkSection}
                    disabled={!effectiveMarkClass}
                    onChange={(e) => setSelectedSection(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold disabled:opacity-50"
                  >
                    <option value="">-- Select Section --</option>
                    <option value="ALL">Combined (All Sections)</option>
                    {markEntrySections.map((sec) => (
                      <option key={sec} value={sec}>
                        {effectiveMarkGroup !== 'All'
                          ? formatGroupSectionDisplay(effectiveMarkGroup, sec)
                          : sec === 'Common'
                          ? 'Combined'
                          : `Section ${sec}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className={markEntryGroups.length > 0 ? 'md:col-span-3' : 'md:col-span-4'}>
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  Subject * ({classSubjectsForMarkEntry.length} active)
                </label>
                <select
                  value={currentSubject?.id || ''}
                  disabled={!effectiveMarkClass}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-primary-container disabled:opacity-50"
                >
                  <option value="">
                    {!effectiveMarkClass
                      ? '-- Select Class First --'
                      : classSubjectsForMarkEntry.length === 0
                      ? `No subjects for ${effectiveMarkClass}`
                      : '-- Select Subject --'}
                  </option>
                  {classSubjectsForMarkEntry.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} (Code: {sub.code}) • {formatSubjectGroupsLabel(sub)}
                      {sub.religionRestriction ? ` [${sub.religionRestriction} Only]` : ''}
                      {sub.genderRestriction === 'Female' ? ' [Female Only]' : ''}
                      {sub.canBeFourthSubject ? ' [Elective / 4th]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {!effectiveMarkClass || !effectiveMarkSection || !currentSubject ? (
            <div className="rounded-2xl bg-surface-container-lowest border border-dashed border-outline-variant/40 p-10 text-center space-y-4 text-xs">
              <div className="w-11 h-11 rounded-2xl bg-primary-fixed/40 text-primary-container flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-on-surface">
                  {!effectiveMarkClass
                    ? 'Select a Class, Section & Subject to Open the Mark Entry Roster'
                    : !effectiveMarkSection
                    ? `Select Section for ${effectiveMarkClass} to Continue`
                    : `Select a Subject for ${effectiveMarkClass} to Enter or Upload Marks`}
                </h3>
                <p className="text-on-surface-variant max-w-md mx-auto">
                  The roster stays hidden until you choose your target cohort and paper so mark entry and Excel bulk uploads stay targeted and mistake-free.
                </p>
              </div>
              {!effectiveMarkClass ? (
                <div className="flex flex-wrap justify-center gap-2">
                  {markEntryClasses.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedClass(c.name);
                        setSelectedMarkGroup('All');
                        setSelectedSection('');
                        setSelectedSubjectId('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-primary-fixed/30 border border-outline-variant/30 font-semibold cursor-pointer"
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              ) : (
                classSubjectsForMarkEntry.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-2 max-w-2xl mx-auto">
                    {classSubjectsForMarkEntry.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          if (!effectiveMarkSection) setSelectedSection('ALL');
                          setSelectedSubjectId(sub.id);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-primary-fixed/30 border border-outline-variant/30 font-semibold cursor-pointer"
                      >
                        {sub.name} ({sub.code})
                      </button>
                    ))}
                  </div>
                )
              )}
            </div>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-bold text-on-surface">
                    {currentSubject.name} (Code: {currentSubject.code}) · Total: {currentSubject.totalFullMarks} (Pass: {currentSubject.totalPassMarks})
                  </span>
                  <div className="text-on-surface-variant font-mono mt-0.5 text-[11px] flex flex-wrap gap-x-2">
                    {[
                      cqActive
                        ? `CQ: ${currentSubject.components.cq.fullMarks}/${currentSubject.components.cq.passMarks}`
                        : null,
                      mcqActive
                        ? `MCQ: ${currentSubject.components.mcq.fullMarks}/${currentSubject.components.mcq.passMarks}`
                        : null,
                      pracActive
                        ? `Practical: ${currentSubject.components.practical.fullMarks}/${currentSubject.components.practical.passMarks}`
                        : null,
                      ctActive && ctConfig
                        ? ctConfig.mode === 'subject'
                          ? `CT: ${ctConfig.fullMarks}/${ctConfig.passMarks}${
                              ctConfig.conversionPercent < 100
                                ? ` (${ctConfig.conversionPercent}%)`
                                : ''
                            }`
                          : `CT Weighted ${100 - ctConfig.writtenRatioPercent}%`
                        : null,
                      ...activeCustomHeads.map((c) => {
                        const conv = getEffectiveConversionPercent(c.conversionPercent);
                        return `${c.label}: ${c.fullMarks}/${c.passMarks}${
                          conv < 100 ? ` (${conv}%)` : ''
                        }`;
                      }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  {isRosterLocked && (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold">
                      LOCKED ROSTER
                    </span>
                  )}
                  <span className="text-secondary">
                    Inspector: {assignedTeacher ? assignedTeacher.name : 'Assigned Faculty'}
                  </span>
                </div>
              </div>

              {/* Subject Dispatch Status Strip */}
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-on-surface">
                    {effectiveMarkClass} {effectiveMarkSection === 'ALL' ? '' : `(Sec ${effectiveMarkSection})`} · Tabulation Dispatch Tracker
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Click any subject to open its roster &amp; send marks to Tabulation
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {classSubjectsForMarkEntry.map((sub) => {
                    const subMarks = markEntries.filter((m) => {
                      if (m.examId !== currentExam.id || m.subjectId !== sub.id) return false;
                      const stu = students.find((s) => s.id === m.studentId);
                      if (!stu || stu.className !== effectiveMarkClass) return false;
                      if (
                        effectiveMarkSection !== 'ALL' &&
                        effectiveMarkSection !== 'Common' &&
                        stu.sectionName !== effectiveMarkSection
                      ) {
                        return false;
                      }
                      return true;
                    });
                    const subSentCount = subMarks.filter((m) => m.isSentToTabulation).length;
                    const isActive = sub.id === currentSubject.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSelectedSubjectId(sub.id)}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-primary-container/10 border-primary-container ring-1 ring-primary-container'
                            : 'bg-surface-container-low/60 border-outline-variant/25 hover:bg-surface-container-low'
                        }`}
                      >
                        <div className="font-bold text-on-surface truncate">{sub.name}</div>
                        <div className="flex items-center justify-between text-[10px] font-mono mt-1">
                          <span className="text-on-surface-variant">Entered: {subMarks.length}</span>
                          <span
                            className={`font-bold ${
                              subSentCount > 0 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {subSentCount > 0 ? `Sent (${subSentCount})` : 'Not Sent'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const isMarkEntryMarksOnly =
                  resolveExamGradingMode(currentExam, effectiveMarkClass) === 'marks-only';
                const rosterStates = eligibleStudents.map((stu) => ({
                  stu,
                  state: getStudentMarkState(stu.id),
                }));
                const enteredCount = rosterStates.filter(
                  (r) => !r.state.isPending && !r.state.draft.isAbsent
                ).length;
                const absentCount = rosterStates.filter((r) =>
                  Boolean(r.state.draft.isAbsent)
                ).length;
                const pendingCount = rosterStates.filter((r) => r.state.isPending).length;

                const isSubjectSentToTabulation =
                  eligibleStudents.length > 0 &&
                  eligibleStudents.some((stu) => {
                    const mark = markEntries.find(
                      (m) =>
                        m.examId === currentExam.id &&
                        m.studentId === stu.id &&
                        m.subjectId === currentSubject.id
                    );
                    return mark?.isSentToTabulation;
                  });

                const handleSendCurrentPaperToTabulation = () => {
                  const hasUnsavedDrafts = rosterStates.some(
                    (r) => Boolean(localMarks[scopeKey(r.stu.id)]) && !r.state.isPending
                  );
                  if (hasUnsavedDrafts && !isRosterLocked) {
                    handleSaveCurrentMarks();
                  }
                  sendMarksToTabulation({
                    examId: currentExam.id,
                    subjectId: currentSubject.id,
                    className: effectiveMarkClass,
                    sectionName: effectiveMarkSection,
                  });
                  showToast(`Sent ${currentSubject.name} marks to Tabulation.`);
                };

                const handleBulkSendAllToTabulation = () => {
                  const hasUnsavedDrafts = rosterStates.some(
                    (r) => Boolean(localMarks[scopeKey(r.stu.id)]) && !r.state.isPending
                  );
                  if (hasUnsavedDrafts && !isRosterLocked) {
                    handleSaveCurrentMarks();
                  }
                  bulkSendMarksToTabulation({ examId: currentExam.id });
                  showToast('All roster marks for this examination have been sent to Tabulation.');
                };

                return (
                  <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-sm text-on-surface">
                          Student Roster ({eligibleStudents.length} candidates)
                          {isMarkEntryMarksOnly && (
                            <span className="ml-2 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                              Marks-Only Mode
                            </span>
                          )}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono mt-1">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">
                            Entered: {enteredCount}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-red-50 text-red-800 font-bold">
                            Absent (AB): {absentCount}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">
                            Pending: {pendingCount}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              isSubjectSentToTabulation
                                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}
                          >
                            {isSubjectSentToTabulation ? 'Tabulation: Sent' : 'Tabulation: Not Sent'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={excelInputRef}
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          className="hidden"
                          onChange={handleExcelFileSelected}
                        />
                        <button
                          type="button"
                          disabled={eligibleStudents.length === 0}
                          onClick={() =>
                            downloadSubjectMarksExcelTemplate({
                              exam: currentExam,
                              subject: currentSubject,
                              students: eligibleStudents,
                              existingMarks: markEntries,
                              className: effectiveMarkClass,
                              sectionName: effectiveMarkSection,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-bold disabled:opacity-50 cursor-pointer"
                          title="Download subject-wise Excel marks template pre-filled with candidates"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Download Excel (.xlsx)</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRosterLocked || eligibleStudents.length === 0}
                          onClick={() => excelInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                          title="Upload filled Excel or CSV marks sheet with range validation preview"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>Upload Excel</span>
                        </button>
                        {activeCustomHeads.length > 0 && (
                          <button
                            type="button"
                            disabled={isRosterLocked || eligibleStudents.length === 0}
                            onClick={handleOpenPullAttendanceModal}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                            title="Calculate and fill draft Attendance marks from the Daily Attendance register"
                          >
                            <CalendarCheck2 className="w-3.5 h-3.5" />
                            <span>Pull from Attendance</span>
                          </button>
                        )}
                        {pendingCount > 0 && !isRosterLocked && (
                          <button
                            type="button"
                            onClick={handleMarkPendingAbsent}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 text-red-800 border border-red-200 text-xs font-bold hover:bg-red-100 cursor-pointer"
                          >
                            Mark Pending as AB
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isRosterLocked}
                          onClick={handleSaveCurrentMarks}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-bold hover:bg-primary disabled:opacity-50 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">save</span>
                          Save Entered Marks
                        </button>
                        {isSubjectSentToTabulation ? (
                          <button
                            type="button"
                            onClick={() => {
                              recallMarksFromTabulation({
                                examId: currentExam.id,
                                subjectId: currentSubject.id,
                                className: effectiveMarkClass,
                                sectionName: effectiveMarkSection,
                              });
                              showToast(`Recalled ${currentSubject.name} marks from Tabulation.`);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                            title="Recall marks for this subject from Tabulation"
                          >
                            <span className="material-symbols-outlined text-[16px]">undo</span>
                            Recall from Tabulation
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleSendCurrentPaperToTabulation}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                            title="Save & send entered marks for this paper to Tabulation"
                          >
                            <span className="material-symbols-outlined text-[16px]">send</span>
                            Send to Tabulation
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleBulkSendAllToTabulation}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                          title="Send all entered marks across all classes to Tabulation"
                        >
                          <span className="material-symbols-outlined text-[16px]">all_inbox</span>
                          Bulk Send All to Tabulation
                        </button>
                        {isRosterLocked ? (
                          <button
                            type="button"
                            onClick={handleUnlockCurrentRoster}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold hover:bg-amber-200 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">lock_open</span>
                            Unlock Roster
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleLockCurrentRoster}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">lock</span>
                            Lock Roster
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-surface-container-low text-on-surface-variant">
                            <th className="py-3 px-3 font-semibold">Roll</th>
                            <th className="py-3 px-3 font-semibold">Student Name</th>
                            <th className="py-3 px-3 font-semibold text-center">Absent?</th>
                            {cqActive && (
                              <th className="py-3 px-3 font-semibold text-center">
                                CQ (Max {currentSubject.components.cq.fullMarks})
                              </th>
                            )}
                            {mcqActive && (
                              <th className="py-3 px-3 font-semibold text-center">
                                MCQ (Max {currentSubject.components.mcq.fullMarks})
                              </th>
                            )}
                            {pracActive && (
                              <th className="py-3 px-3 font-semibold text-center">
                                Practical (Max {currentSubject.components.practical.fullMarks})
                              </th>
                            )}
                            {markEntryHasConversion && (
                              <th className="py-3 px-3 font-semibold text-center bg-sky-500/10 text-sky-900">
                                Conv. Sub
                              </th>
                            )}
                            {ctActive && ctConfig && (
                              <th className="py-3 px-3 font-semibold text-center bg-amber-500/10 text-amber-900">
                                CT (Max {ctConfig.fullMarks}
                                {ctConfig.mode === 'subject' && ctConfig.conversionPercent < 100
                                  ? ` · ${ctConfig.conversionPercent}%`
                                  : ''}
                                )
                              </th>
                            )}
                            {activeCustomHeads.map((c) => {
                              const conv = getEffectiveConversionPercent(c.conversionPercent);
                              return (
                                <th
                                  key={c.id}
                                  className="py-3 px-3 font-semibold text-center bg-indigo-500/10 text-indigo-950"
                                >
                                  {c.label} (Max {c.fullMarks}
                                  {conv < 100 ? ` · ${conv}%` : ''})
                                </th>
                              );
                            })}
                            <th className="py-3 px-3 font-semibold text-center">Total</th>
                            {isMarkEntryMarksOnly ? (
                              <th className="py-3 px-3 font-semibold text-center">%</th>
                            ) : (
                              <>
                                <th className="py-3 px-3 font-semibold text-center">Grade</th>
                                <th className="py-3 px-3 font-semibold text-center">GP</th>
                              </>
                            )}
                            <th className="py-3 px-3 font-semibold text-center">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/10">
                          {rosterStates.map(({ stu, state: st }, rowIdx) => {
                            const { draft, isPending, evalNums } = st;
                            const isFourth = stu.optionalFourthSubjectId === currentSubject.id;
                            const evalRes = evaluateSubjectResult(
                              currentSubject,
                              evalNums,
                              isFourth,
                              currentExam
                            );
                            const pctStr =
                              currentSubject.totalFullMarks > 0
                                ? `${Math.round((evalRes.total / currentSubject.totalFullMarks) * 100)}%`
                                : '0%';

                            return (
                              <tr
                                key={stu.id}
                                className={`transition-colors ${
                                  draft.isAbsent
                                    ? 'bg-red-50/50 hover:bg-red-50'
                                    : isPending
                                    ? 'hover:bg-surface-container-low/40'
                                    : 'bg-emerald-50/20 hover:bg-emerald-50/40'
                                }`}
                              >
                                <td className="py-3 px-3 font-bold font-mono tabular-nums">
                                  #{stu.rollNumber}
                                </td>
                                <td className="py-3 px-3">
                                  <span className="font-semibold block">{stu.fullName}</span>
                                  <span className="text-[10px] text-on-surface-variant font-mono">
                                    {stu.systemId} &bull; {formatGroupSectionDisplay(stu.group, stu.sectionName)}
                                    {isFourth && (
                                      <span className="ml-1 text-primary-container font-bold">
                                        · 4th Sub
                                      </span>
                                    )}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <label className="inline-flex items-center gap-1 cursor-pointer font-bold text-[11px] text-red-700">
                                    <input
                                      type="checkbox"
                                      disabled={isRosterLocked}
                                      checked={Boolean(draft.isAbsent)}
                                      onChange={(e) => handleToggleAbsent(stu.id, e.target.checked)}
                                      className="w-4 h-4 rounded text-red-600 focus:ring-red-500 cursor-pointer"
                                    />
                                    <span>AB</span>
                                  </label>
                                </td>

                                {cqActive && (
                                  <td className="py-2 px-3 text-center">
                                    {draft.isAbsent ? (
                                      <span className="font-bold font-mono text-red-600 text-xs">AB</span>
                                    ) : (
                                      <input
                                        type="number"
                                        data-mark-cell={`admin-cq-${rowIdx}`}
                                        disabled={isRosterLocked}
                                        min={0}
                                        max={currentSubject.components.cq.fullMarks}
                                        placeholder="—"
                                        value={draft.cq}
                                        onChange={(e) =>
                                          handleScoreChange(stu.id, 'cq', e.target.value)
                                        }
                                        onKeyDown={(e) => handleMarkKeyDown(e, rowIdx, 'cq')}
                                        className="w-16 px-2 py-1.5 text-center font-bold font-mono rounded-lg border border-outline-variant/30 bg-white disabled:bg-surface-container-low disabled:opacity-70 text-xs placeholder:text-slate-400"
                                      />
                                    )}
                                  </td>
                                )}

                                {mcqActive && (
                                  <td className="py-2 px-3 text-center">
                                    {draft.isAbsent ? (
                                      <span className="font-bold font-mono text-red-600 text-xs">AB</span>
                                    ) : (
                                      <input
                                        type="number"
                                        data-mark-cell={`admin-mcq-${rowIdx}`}
                                        disabled={isRosterLocked}
                                        min={0}
                                        max={currentSubject.components.mcq.fullMarks}
                                        placeholder="—"
                                        value={draft.mcq}
                                        onChange={(e) =>
                                          handleScoreChange(stu.id, 'mcq', e.target.value)
                                        }
                                        onKeyDown={(e) => handleMarkKeyDown(e, rowIdx, 'mcq')}
                                        className="w-16 px-2 py-1.5 text-center font-bold font-mono rounded-lg border border-outline-variant/30 bg-white disabled:bg-surface-container-low disabled:opacity-70 text-xs placeholder:text-slate-400"
                                      />
                                    )}
                                  </td>
                                )}

                                {pracActive && (
                                  <td className="py-2 px-3 text-center">
                                    {draft.isAbsent ? (
                                      <span className="font-bold font-mono text-red-600 text-xs">AB</span>
                                    ) : (
                                      <input
                                        type="number"
                                        data-mark-cell={`admin-practical-${rowIdx}`}
                                        disabled={isRosterLocked}
                                        min={0}
                                        max={currentSubject.components.practical.fullMarks}
                                        placeholder="—"
                                        value={draft.practical}
                                        onChange={(e) =>
                                          handleScoreChange(stu.id, 'practical', e.target.value)
                                        }
                                        onKeyDown={(e) => handleMarkKeyDown(e, rowIdx, 'practical')}
                                        className="w-16 px-2 py-1.5 text-center font-bold font-mono rounded-lg border border-outline-variant/30 bg-white disabled:bg-surface-container-low disabled:opacity-70 text-xs placeholder:text-slate-400"
                                      />
                                    )}
                                  </td>
                                )}

                                {markEntryHasConversion && (
                                  <td className="py-2 px-3 text-center font-mono font-bold text-xs tabular-nums bg-sky-500/5 text-sky-900">
                                    {draft.isAbsent ? (
                                      <span className="text-red-600">AB</span>
                                    ) : isPending ? (
                                      '—'
                                    ) : (
                                      formatCleanMark(evalRes.writtenConvertedSubtotal)
                                    )}
                                  </td>
                                )}

                                {ctActive && ctConfig && (
                                  <td className="py-2 px-3 text-center bg-amber-500/5">
                                    {draft.isAbsent ? (
                                      <span className="font-bold font-mono text-red-600 text-xs">AB</span>
                                    ) : (
                                      <input
                                        type="number"
                                        data-mark-cell={`admin-ct-${rowIdx}`}
                                        disabled={isRosterLocked}
                                        min={0}
                                        max={ctConfig.fullMarks}
                                        placeholder="—"
                                        value={draft.ct === undefined ? '' : draft.ct}
                                        onChange={(e) =>
                                          handleScoreChange(stu.id, 'ct', e.target.value)
                                        }
                                        onKeyDown={(e) => handleMarkKeyDown(e, rowIdx, 'ct')}
                                        className="w-16 px-2 py-1.5 text-center font-bold font-mono rounded-lg border border-amber-300 bg-amber-50/50 text-xs placeholder:text-slate-400"
                                      />
                                    )}
                                  </td>
                                )}

                                {activeCustomHeads.map((c) => (
                                  <td key={c.id} className="py-2 px-3 text-center bg-indigo-500/5">
                                    {draft.isAbsent ? (
                                      <span className="font-bold font-mono text-red-600 text-xs">AB</span>
                                    ) : (
                                      <input
                                        type="number"
                                        data-mark-cell={`admin-custom-${c.id}-${rowIdx}`}
                                        disabled={isRosterLocked}
                                        min={0}
                                        max={c.fullMarks}
                                        placeholder="—"
                                        value={draft.customMarks?.[c.id] ?? ''}
                                        onChange={(e) =>
                                          handleCustomScoreChange(
                                            stu.id,
                                            c.id,
                                            c.fullMarks,
                                            e.target.value
                                          )
                                        }
                                        onKeyDown={(e) =>
                                          handleMarkKeyDown(e, rowIdx, `custom-${c.id}`)
                                        }
                                        className="w-16 px-2 py-1.5 text-center font-bold font-mono rounded-lg border border-indigo-300 bg-white disabled:bg-surface-container-low disabled:opacity-70 text-xs placeholder:text-slate-400"
                                      />
                                    )}
                                  </td>
                                ))}
                                <td className="py-3 px-3 text-center font-bold font-mono tabular-nums">
                                  {draft.isAbsent ? (
                                    <span className="text-red-700 font-bold">AB</span>
                                  ) : isPending ? (
                                    <span className="text-on-surface-variant">—</span>
                                  ) : (
                                    formatCleanMark(evalRes.total)
                                  )}
                                </td>
                                {isMarkEntryMarksOnly ? (
                                  <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                                    {isPending ? (
                                      <span className="text-on-surface-variant">—</span>
                                    ) : draft.isAbsent ? (
                                      '0%'
                                    ) : (
                                      pctStr
                                    )}
                                  </td>
                                ) : (
                                  <>
                                    <td className="py-3 px-3 text-center font-bold">
                                      {isPending ? (
                                        <span className="text-on-surface-variant">—</span>
                                      ) : (
                                        <span className={draft.isAbsent ? 'text-red-700 font-extrabold' : ''}>
                                          {evalRes.letterGrade}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                                      {isPending ? (
                                        <span className="text-on-surface-variant">—</span>
                                      ) : draft.isAbsent ? (
                                        '0.0'
                                      ) : (
                                        evalRes.gradePoint.toFixed(1)
                                      )}
                                    </td>
                                  </>
                                )}
                                <td className="py-3 px-3 text-center font-semibold">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                      draft.isAbsent
                                        ? 'bg-red-100 text-red-800'
                                        : isPending
                                        ? 'bg-surface-container text-on-surface-variant'
                                        : evalRes.isPassed
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : 'bg-red-50 text-red-800'
                                    }`}
                                  >
                                    {draft.isAbsent
                                      ? 'Absent (AB)'
                                      : isPending
                                      ? 'Pending'
                                      : evalRes.isPassed
                                      ? 'Passed'
                                      : 'Failed'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <ExcelMarkImportModal
                      isOpen={excelModalOpen}
                      fileName={excelFileName}
                      subjectName={currentSubject.name}
                      subjectCode={currentSubject.code}
                      ctEnabled={ctActive}
                      cqEnabled={cqActive}
                      mcqEnabled={mcqActive}
                      pracEnabled={pracActive}
                      customHeadLabels={activeCustomHeads.map((c) => ({ id: c.id, label: c.label }))}
                      rows={excelPreviewRows}
                      onClose={() => setExcelModalOpen(false)}
                      onConfirmImport={handleConfirmExcelImport}
                    />
                  </div>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 4: QUERY-FIRST TABULATION, PAIRED PAPERS, WITH/WITHOUT GPA & 6 REPORTS */}
      {subTab === 'tabulation-joined' && (
        <div className="space-y-6">
          {/* Controls, Grading Mode & 6-Report Switcher */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4 text-xs no-print">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-outline-variant/20 pb-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Academic Year</label>
                  <select
                    value={tabYear}
                    onChange={(e) => setTabYear(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
                  >
                    <option value="ALL">All Years</option>
                    {instituteSessions.map((sess) => (
                      <option key={sess.year} value={sess.year}>
                        {sess.year}
                        {sess.isCurrent ? ' (Active)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Class *</label>
                  <select
                    value={effectiveTabClass}
                    onChange={(e) => {
                      setTabClass(e.target.value);
                      setTabGroup('ALL');
                      setTabSection('ALL');
                    }}
                    className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-primary-container"
                  >
                    <option value="">-- Select Class --</option>
                    <option value="ALL">All Classes (Combined Ledger)</option>
                    {tabClassOptions.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>

                {tabClassGroups.length > 0 && (
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Filter Group</label>
                    <select
                      value={effectiveTabGroup}
                      onChange={(e) => {
                        setTabGroup(e.target.value as 'ALL' | AcademicGroup);
                        setTabSection('ALL');
                      }}
                      className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="ALL">All Groups</option>
                      {tabClassGroups.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {effectiveTabClass && effectiveTabClass !== 'ALL' && !isSingleBatchCohort(tabSections) && (
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Filter Section</label>
                    <select
                      value={effectiveTabSection}
                      onChange={(e) => setTabSection(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="ALL">All Sections</option>
                      {tabSections.map((sec) => (
                        <option key={sec} value={sec}>
                          {effectiveTabGroup !== 'ALL'
                            ? formatGroupSectionDisplay(effectiveTabGroup, sec)
                            : sec === 'Common'
                            ? 'Combined'
                            : `Section ${sec}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Compilation Mode</label>
                  <select
                    value={joinedMode}
                    onChange={(e) =>
                      setJoinedMode(e.target.value as 'single' | 'subject-average' | 'term-average')
                    }
                    className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-primary-container"
                  >
                    <option value="single">Single Exam Tabulation ({currentExam.term})</option>
                    <option value="subject-average">Joined Result: Subject-Wise Average</option>
                    <option value="term-average">Joined Result: Term Total / GPA Average</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Result Grading Mode
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={tabGradingOverride}
                      onChange={(e) =>
                        setTabGradingOverride(
                          e.target.value as 'exam-default' | 'gpa' | 'marks-only'
                        )
                      }
                      className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-secondary"
                    >
                      <option value="exam-default">
                        Exam Default ({resolveExamGradingMode(currentExam, effectiveTabClass && effectiveTabClass !== 'ALL' ? effectiveTabClass : undefined) === 'marks-only' ? 'Marks-Only' : 'With GPA'})
                      </option>
                      <option value="gpa">With GPA (5.00 Scale)</option>
                      <option value="marks-only">Without GPA (Marks-Only)</option>
                    </select>
                    {effectiveTabClass && effectiveTabClass !== 'ALL' && tabGradingOverride !== 'exam-default' && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextClassModes = {
                            ...(currentExam.classGradingModes || {}),
                            [effectiveTabClass]: tabGradingOverride,
                          };
                          updateExam(currentExam.id, { classGradingModes: nextClassModes });
                          setTabGradingOverride('exam-default');
                          showToast(
                            `Saved "${tabGradingOverride === 'marks-only' ? 'Without GPA (Marks-Only)' : 'With GPA'}" mode permanently for ${effectiveTabClass} in this exam.`
                          );
                        }}
                        className="px-2.5 py-2 rounded-xl bg-secondary text-on-secondary font-bold cursor-pointer whitespace-nowrap"
                        title={`Persist this mode for ${effectiveTabClass} across marksheets & public results`}
                      >
                        Save for {effectiveTabClass}
                      </button>
                    )}
                  </div>
                </div>
                {effectiveTabClass && effectiveTabClass !== 'ALL' && (
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Marksheet Conv. Total
                    </label>
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold text-on-surface cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={Boolean(currentExam.classShowConvertedSubtotal?.[effectiveTabClass])}
                        onChange={(e) => {
                          const nextMap = {
                            ...(currentExam.classShowConvertedSubtotal || {}),
                            [effectiveTabClass]: e.target.checked,
                          };
                          updateExam(currentExam.id, { classShowConvertedSubtotal: nextMap });
                          showToast(
                            `Marksheet Converted Subtotal ${e.target.checked ? 'SHOWN' : 'HIDDEN'} for ${effectiveTabClass} in this exam.`
                          );
                        }}
                        className="w-3.5 h-3.5 rounded text-primary-container"
                      />
                      <span>Show for {effectiveTabClass}</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isTabQueried && tabReportView === 'tr-sheet' && (
                  <>
                    <select
                      aria-label="Tabulation Paper Size"
                      value={trPaperSize}
                      onChange={(e) => setTrPaperSize(e.target.value as 'legal' | 'a3' | 'a4')}
                      className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="legal">Legal Landscape TR</option>
                      <option value="a3">A3 Landscape TR</option>
                      <option value="a4">A4 Landscape</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowPrintableTrSheet((p) => !p)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold cursor-pointer border ${
                        showPrintableTrSheet
                          ? 'bg-primary-container text-on-primary border-primary-container'
                          : 'bg-surface-container hover:bg-surface-container-high border-transparent'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">table_view</span>
                      {showPrintableTrSheet ? 'Exit Print View' : 'TR Print View'}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportTabulationCsv}
                      disabled={tabulationRows.length === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print TR ({trPaperSize.toUpperCase()})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={!hasAnySentMarks}
                  onClick={handleSaveTabulationSnapshot}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary text-on-secondary font-bold cursor-pointer shadow-xs hover:bg-secondary/90 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">save</span>
                  Save Snapshot
                </button>
                <button
                  type="button"
                  disabled={!currentExam.savedTabulation || currentExam.savedTabulation.records.length === 0}
                  onClick={handlePublishExamNow}
                  title={
                    !currentExam.savedTabulation
                      ? 'Save the Official Tabulation Snapshot first to enable publication'
                      : 'Publish exam results strictly from the saved Official Tabulation Snapshot'
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-[16px]">publish</span>
                  {currentExam.status === 'Published' ? 'Re-Publish' : 'Publish Results'}
                </button>
                {currentExam.status === 'Published' && (
                  <button
                    type="button"
                    onClick={handleUnpublishExamNow}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    Unpublish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPublicPreviewClass(
                      effectiveTabClass && effectiveTabClass !== 'ALL' ? effectiveTabClass : ''
                    );
                    setShowPublicPreviewModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 font-bold cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-primary-container" />
                  Test Result Preview
                </button>
              </div>
            </div>

            {/* Tabulation & Reports Switcher */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {(
                [
                  { id: 'tr-sheet', label: '1. Gazette Tabulation Sheet (TR)' },
                  { id: 'notice-board', label: '2. Notice Board Merit & Roll List' },
                  { id: 'class-summary', label: '3. Class Summary Report' },
                  { id: 'failure-analysis', label: '4. Failed Summary Report' },
                  { id: 'custom-builder', label: '5. Custom Report Builder (PDF)' },
                ] as const
              ).map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setTabReportView(rep.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    tabReportView === rep.id
                      ? 'bg-secondary text-on-secondary border-secondary shadow-xs'
                      : 'bg-surface-container-low text-on-surface-variant border-outline-variant/25 hover:text-on-surface'
                  }`}
                >
                  {rep.label}
                </button>
              ))}
            </div>

            {hasAnySentMarks && !currentExam.savedTabulation && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-amber-700">pending_actions</span>
                  <span>
                    <strong>Temporary Draft Tabulation:</strong> These figures are live calculations from sent marks and are <strong>not yet saved</strong> to the school database. Save the Tabulation Snapshot to enable Result Publication &amp; official marksheet downloads.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSaveTabulationSnapshot}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-900 hover:bg-amber-800 text-white font-bold cursor-pointer"
                >
                  Save Official Tabulation Now
                </button>
              </div>
            )}

            {currentExam.savedTabulation && (
              <div
                className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs no-print ${
                  isSnapshotStale
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      isSnapshotStale ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {isSnapshotStale ? 'update' : 'verified'}
                  </span>
                  <span>
                    <strong>Official Tabulation Snapshot Saved:</strong>{' '}
                    {formatDateDDMMYYYY(currentExam.savedTabulation.savedAt.slice(0, 10))} &bull;{' '}
                    {currentExam.savedTabulation.records.length} candidates stored in database.
                    {isSnapshotStale
                      ? ' Newer marks have been dispatched to Tabulation since this snapshot was saved — click Update Saved Snapshot to refresh official transcripts.'
                      : ' Student transcripts, public search, and marksheets are generated strictly from this saved tabulation.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSaveTabulationSnapshot}
                  className={`px-3 py-1.5 rounded-xl text-white font-bold cursor-pointer ${
                    isSnapshotStale
                      ? 'bg-amber-800 hover:bg-amber-900'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  Update Saved Snapshot
                </button>
              </div>
            )}

            {showPrintableTrSheet && isTabQueried && tabReportView === 'tr-sheet' && (
              <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-3 no-print">
                <span className="font-semibold">
                  TR Print Layout Active ({trPaperSize.toUpperCase()} Landscape) — Use browser Print → Landscape &amp; Paper Size &quot;{trPaperSize.toUpperCase()}&quot; to save PDF.
                </span>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-900 text-white font-bold cursor-pointer"
                >
                  Print Now
                </button>
              </div>
            )}

            {joinedMode !== 'single' && (
              <div className="space-y-2">
                <span className="font-bold text-on-surface block">
                  Select Terms to Combine ({joinedMode === 'subject-average' ? 'Averaging each subject across selected terms' : 'Averaging term totals & GPAs'}):
                </span>
                <div className="flex flex-wrap gap-3">
                  {exams.map((ex) => (
                    <label
                      key={ex.id}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/25 cursor-pointer font-semibold"
                    >
                      <input
                        type="checkbox"
                        checked={selectedJoinedExamIds.includes(ex.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedJoinedExamIds([...selectedJoinedExamIds, ex.id]);
                          else setSelectedJoinedExamIds(selectedJoinedExamIds.filter((id) => id !== ex.id));
                        }}
                      />
                      <span>{ex.term} ({ex.academicYear})</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Summary KPI Strip (when queried) */}
            {isTabQueried && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 no-print">
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/20">
                  <span className="text-on-surface-variant block">Total Candidates</span>
                  <span className="text-xl font-bold font-mono tabular-nums">{tabulationRows.length}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-800 block">Total Passed</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-emerald-900">
                    {passedCount} ({tabulationRows.length ? Math.round((passedCount / tabulationRows.length) * 100) : 0}%)
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-amber-900 block">
                    {isTabMarksOnly ? '80%+ Distinction' : 'GPA 5.00 / A+'}
                  </span>
                  <span className="text-xl font-bold font-mono tabular-nums text-amber-900">
                    {isTabMarksOnly
                      ? tabulationRows.filter((r) => r.percentage >= 80).length
                      : aPlusCount}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200">
                  <span className="text-red-800 block">Failed / Unsuccessful</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-red-800">
                    {tabulationRows.length - passedCount}
                  </span>
                </div>
              </div>
            )}
          </div>

          {!isTabQueried ? (
            <div className="rounded-2xl bg-surface-container-lowest border border-dashed border-outline-variant/40 p-10 text-center space-y-4 text-xs">
              <div className="w-11 h-11 rounded-2xl bg-primary-fixed/40 text-primary-container flex items-center justify-center mx-auto">
                <Filter className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-on-surface">
                  Query a Class (or Combined All Classes) to View Tabulation &amp; Reports
                </h3>
                <p className="text-on-surface-variant max-w-md mx-auto">
                  Tabulation rows and reports are loaded on demand by Academic Year &amp; Class. Select a class below to view paired 1st/2nd paper splits, With/Without GPA rankings, or analytics reports:
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {tabClassOptions.map((c) => {
                  const sentInClass = students.filter(
                    (s) => s.status === 'Active' && s.className === c.name && sentStudentIds.has(s.id)
                  ).length;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setTabClass(c.name);
                        setTabGroup('ALL');
                        setTabSection('ALL');
                      }}
                      className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-primary-fixed/30 border border-outline-variant/30 font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <span>{c.name}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-outline-variant/20 text-on-surface-variant">
                        {sentInClass} sent
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setTabClass('ALL');
                    setTabGroup('ALL');
                    setTabSection('ALL');
                  }}
                  className="px-3 py-2 rounded-xl bg-secondary/10 hover:bg-secondary/20 border border-secondary/30 text-secondary font-bold cursor-pointer"
                >
                  All Classes Combined
                </button>
              </div>
            </div>
          ) : tabReportView !== 'tr-sheet' ? (
            <ExamReportsPanel
              reportView={tabReportView}
              currentExam={currentExam}
              cohortStudents={students.filter((s) => {
                if (s.status !== 'Active') return false;
                if (tabYear && tabYear !== 'ALL' && s.batchCycle && s.batchCycle !== tabYear) return false;
                if (effectiveTabClass !== 'ALL' && s.className !== effectiveTabClass) return false;
                if (effectiveTabGroup !== 'ALL' && s.group !== effectiveTabGroup) return false;
                if (effectiveTabSection !== 'ALL' && s.sectionName !== effectiveTabSection) return false;
                return true;
              })}
              compiledRecords={compiledTabRecords}
              queriedClass={effectiveTabClass}
              queriedSection={effectiveTabSection}
              gradingMode={effectiveTabGradingMode}
              cmsConfig={cmsConfig}
              signatories={signatories}
              onSaveReportPresets={(presets) => updateCMSConfig({ customExamReportPresets: presets })}
            />
          ) : (
            /* Full Tabulation Sheet (TR Sheet) */
            <div
              className={`rounded-2xl bg-white border border-outline-variant/25 overflow-hidden ${
                showPrintableTrSheet ? `tr-sheet-print-container tr-${trPaperSize} p-6 shadow-md` : ''
              }`}
            >
              {showPrintableTrSheet && (
                <div className="border-b-2 border-primary/30 pb-4 mb-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                  <div className="flex items-center gap-3">
                    {cmsConfig.crestUrl && (
                      <img
                        src={cmsConfig.crestUrl}
                        alt={cmsConfig.schoolName}
                        className="h-12 w-auto object-contain"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div>
                      <h2 className="text-lg font-bold text-primary tracking-tight">
                        {cmsConfig.schoolName.toUpperCase()}
                      </h2>
                      <p className="text-[11px] font-mono text-on-surface-variant">
                        {cmsConfig.address} • {cmsConfig.eiin} • {cmsConfig.boardCode}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-primary-container">
                      Tabulation Register (TR Sheet) — {trPaperSize.toUpperCase()} ({isTabMarksOnly ? 'Marks-Only' : 'GPA 5.00'})
                    </div>
                    <div className="text-xs font-semibold text-on-surface">
                      {joinedMode === 'single'
                        ? currentExam.title
                        : `Combined Result (${joinedMode === 'subject-average' ? 'Subject Average' : 'Term Average'})`}
                    </div>
                    <div className="text-[11px] font-mono text-on-surface-variant">
                      Class: {effectiveTabClass} • Group: {effectiveTabGroup} • Section: {effectiveTabSection} • Candidates: {tabulationRows.length}
                    </div>
                  </div>
                </div>
              )}

              {!hasAnySentMarks ? (
                <div className="p-8 rounded-3xl bg-amber-50 border border-amber-200 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto">
                    <span className="material-symbols-outlined text-[26px]">inbox</span>
                  </div>
                  <h3 className="text-base font-bold text-amber-950">Tabulation is Empty</h3>
                  <p className="text-xs text-amber-800 max-w-md mx-auto">
                    No marks have been sent to the Tabulation Register yet for &quot;{currentExam.title}&quot;.
                    Please open <strong>3. Mark Entry &amp; Excel</strong> and click <strong>&quot;Send to Tabulation&quot;</strong> on each subject, or click <strong>&quot;Bulk Send All to Tabulation&quot;</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('mark-entry')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-900 text-white font-bold text-xs cursor-pointer hover:bg-amber-800"
                  >
                    <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                    Go to Mark Entry Roster
                  </button>
                </div>
              ) : tabulationRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-on-surface-variant">
                  No students in {effectiveTabClass} ({effectiveTabSection}) have sent marks in Tabulation yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs border border-outline-variant/30">
                    <thead>
                      <tr className="bg-surface-container-low text-on-surface border-b border-outline-variant/30">
                        <th rowSpan={2} className="py-2 px-2 text-center border border-outline-variant/30 font-bold w-12">
                          Roll
                        </th>
                        <th rowSpan={2} className="py-2 px-3 border border-outline-variant/30 font-bold min-w-[150px]">
                          Student Name &amp; System ID
                        </th>
                        <th rowSpan={2} className="py-2 px-2.5 border border-outline-variant/30 font-bold min-w-[110px]">
                          Class · Section
                        </th>
                        {cohortSubjectsList.map((sub) => (
                          <th
                            key={sub.code}
                            colSpan={sub.colSpan}
                            className={`py-1.5 px-2 text-center border border-outline-variant/30 font-bold truncate ${
                              sub.isPaired ? 'bg-indigo-50/70 text-indigo-950' : 'bg-surface-container/60'
                            }`}
                            title={`${sub.name} (${sub.code})`}
                          >
                            <span className="block truncate max-w-[200px] mx-auto">{sub.name}</span>
                            <span className="text-[10px] font-mono font-normal text-on-surface-variant">
                              ({sub.code}){sub.isPaired ? ' · Joined 1st+2nd' : ''}
                            </span>
                          </th>
                        ))}
                        <th
                          colSpan={isTabMarksOnly ? 4 : 7}
                          className="py-1.5 px-2 text-center border border-outline-variant/30 font-bold bg-secondary/10 text-secondary"
                        >
                          Overall Result Summary
                        </th>
                      </tr>
                      <tr className="bg-surface-container-lowest text-on-surface-variant border-b border-outline-variant/30 text-[10px] font-semibold">
                        {cohortSubjectsList.map((sub) => (
                          <React.Fragment key={sub.code}>
                            {sub.isPaired ? (
                              <>
                                {sub.pairedPaperCols.map((pc) =>
                                  pc.subCols.map((sc) => (
                                    <th
                                      key={`${pc.subjectCode}-${sc.key}`}
                                      className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono bg-indigo-50/40 text-indigo-950 whitespace-nowrap"
                                    >
                                      {sc.header}
                                    </th>
                                  ))
                                )}
                                <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold bg-slate-100 text-slate-900 whitespace-nowrap">
                                  Comb Total
                                </th>
                                {isTabMarksOnly ? (
                                  <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold">
                                    Res
                                  </th>
                                ) : (
                                  <>
                                    <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold">
                                      GP
                                    </th>
                                    <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold">
                                      Gr
                                    </th>
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                {sub.hasCq && (
                                  <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono">CQ</th>
                                )}
                                {sub.hasMcq && (
                                  <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono">MCQ</th>
                                )}
                                {sub.hasPrac && (
                                  <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono">Prac</th>
                                )}
                                {sub.hasConvertedSub && (
                                  <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold bg-sky-50 text-sky-900 whitespace-nowrap">
                                    Sub ({sub.convLabel})
                                  </th>
                                )}
                                {sub.hasCt && (
                                  <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono bg-amber-50/60">CT</th>
                                )}
                                {sub.activeCustom.map((c) => (
                                  <th key={c.id} className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono" title={c.label}>
                                    {c.label.slice(0, 4)}
                                  </th>
                                ))}
                                <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold bg-slate-100 text-slate-900">
                                  Tot
                                </th>
                                <th className="py-1 px-1.5 text-center border border-outline-variant/30 font-mono font-bold">
                                  {isTabMarksOnly ? 'Res' : 'GP/Gr'}
                                </th>
                              </>
                            )}
                          </React.Fragment>
                        ))}
                        <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">Total</th>
                        {isTabMarksOnly ? (
                          <>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">%</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">Status</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">Merit Rank</th>
                          </>
                        ) : (
                          <>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono">Core GPA</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono">4th Bonus</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold text-primary">Final GPA</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">Grade</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">Status</th>
                            <th className="py-1 px-2 text-center border border-outline-variant/30 font-mono font-bold">Merit Rank</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/20">
                      {tabulationRows.map((row) => (
                        <tr key={row.student.id} className="hover:bg-surface-container-low/40">
                          <td className="py-2 px-2 text-center font-mono font-bold tabular-nums border border-outline-variant/20">
                            #{row.student.rollNumber}
                          </td>
                          <td className="py-2 px-3 border border-outline-variant/20">
                            <div className="font-bold text-on-surface truncate max-w-[160px]">{row.student.fullName}</div>
                            <div className="text-[10px] font-mono text-on-surface-variant">{row.student.systemId}</div>
                          </td>
                          <td className="py-2 px-2.5 border border-outline-variant/20 text-[11px]">
                            <div>{row.student.className}</div>
                            <div className="text-[10px] text-on-surface-variant">
                              {formatGroupSectionDisplay(row.student.group, row.student.sectionName)}
                            </div>
                          </td>
                          {cohortSubjectsList.map((colSub) => {
                            const stuSub = row.subjects.find((s) => s.subjectCode === colSub.code);
                            if (!stuSub) {
                              return (
                                <td
                                  key={colSub.code}
                                  colSpan={colSub.colSpan}
                                  className="py-2 px-1 text-center font-mono text-[10px] text-on-surface-variant/50 border border-outline-variant/20 bg-surface-container-low/20"
                                >
                                  —
                                </td>
                              );
                            }
                            if (colSub.isPaired) {
                              const papers = stuSub.combinedPapers || [];
                              return (
                                <React.Fragment key={colSub.code}>
                                  {colSub.pairedPaperCols.map((pc) => {
                                    const paper = papers[pc.paperIndex];
                                    return pc.subCols.map((sc) => {
                                      const cellVal = !paper
                                        ? '—'
                                        : paper.isAbsent
                                        ? 'AB'
                                        : sc.key === 'ct'
                                        ? formatCleanMark(paper.ct)
                                        : sc.key === 'cq'
                                        ? formatCleanMark(paper.cq)
                                        : sc.key === 'mcq'
                                        ? formatCleanMark(paper.mcq)
                                        : formatCleanMark(paper.practical);
                                      return (
                                        <td
                                          key={`${pc.subjectCode}-${sc.key}`}
                                          className={`py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20 bg-indigo-50/20 ${
                                            paper?.isAbsent ? 'text-red-600 font-bold' : ''
                                          }`}
                                        >
                                          {cellVal}
                                        </td>
                                      );
                                    });
                                  })}
                                  <td className="py-2 px-1 text-center font-mono text-[10px] font-bold tabular-nums border border-outline-variant/20 bg-slate-50">
                                    {stuSub.isAbsent ? <span className="text-red-600">AB</span> : formatCleanMark(stuSub.total)}
                                  </td>
                                  {isTabMarksOnly ? (
                                    <td
                                      className={`py-2 px-1 text-center font-mono text-[10px] font-bold border border-outline-variant/20 ${
                                        stuSub.isPassed ? 'text-emerald-700' : 'text-red-700'
                                      }`}
                                    >
                                      {stuSub.isPassed ? 'P' : 'F'}
                                    </td>
                                  ) : (
                                    <>
                                      <td
                                        className={`py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20 ${
                                          stuSub.isPassed ? 'text-slate-900 font-semibold' : 'text-red-700 font-bold'
                                        }`}
                                      >
                                        {stuSub.isAbsent ? '0.0' : stuSub.gradePoint.toFixed(1)}
                                      </td>
                                      <td
                                        className={`py-2 px-1 text-center font-mono text-[10px] font-bold border border-outline-variant/20 ${
                                          stuSub.isPassed ? 'text-emerald-700' : 'text-red-700'
                                        }`}
                                      >
                                        {stuSub.letterGrade}
                                      </td>
                                    </>
                                  )}
                                </React.Fragment>
                              );
                            }
                            if (stuSub.isAbsent) {
                              return (
                                <React.Fragment key={colSub.code}>
                                  {colSub.hasCq && (
                                    <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20">AB</td>
                                  )}
                                  {colSub.hasMcq && (
                                    <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20">AB</td>
                                  )}
                                  {colSub.hasPrac && (
                                    <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20">AB</td>
                                  )}
                                  {colSub.hasConvertedSub && (
                                    <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20 bg-sky-50/40">AB</td>
                                  )}
                                  {colSub.hasCt && (
                                    <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20">AB</td>
                                  )}
                                  {colSub.activeCustom.map((c) => (
                                    <td key={c.id} className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20">AB</td>
                                  ))}
                                  <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-600 border border-outline-variant/20 bg-red-50/50">0</td>
                                  <td className="py-2 px-1 text-center font-mono text-[10px] font-bold text-red-700 border border-outline-variant/20">F</td>
                                </React.Fragment>
                              );
                            }
                            return (
                              <React.Fragment key={colSub.code}>
                                {colSub.hasCq && (
                                  <td className="py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20">
                                    {formatCleanMark(stuSub.cq)}
                                  </td>
                                )}
                                {colSub.hasMcq && (
                                  <td className="py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20">
                                    {formatCleanMark(stuSub.mcq)}
                                  </td>
                                )}
                                {colSub.hasPrac && (
                                  <td className="py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20">
                                    {formatCleanMark(stuSub.practical)}
                                  </td>
                                )}
                                {colSub.hasConvertedSub && (
                                  <td className="py-2 px-1 text-center font-mono text-[10px] font-bold tabular-nums border border-outline-variant/20 bg-sky-50/50 text-sky-900">
                                    {formatCleanMark(stuSub.writtenConvertedSubtotal ?? stuSub.cq + stuSub.mcq + stuSub.practical)}
                                  </td>
                                )}
                                {colSub.hasCt && (
                                  <td className="py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20 bg-amber-50/40">
                                    {formatCleanMark(stuSub.ct)}
                                  </td>
                                )}
                                {colSub.activeCustom.map((c) => {
                                  const customMatch = (stuSub.customComponents || []).find((cc) => cc.id === c.id);
                                  return (
                                    <td key={c.id} className="py-2 px-1 text-center font-mono text-[10px] tabular-nums border border-outline-variant/20">
                                      {customMatch ? formatCleanMark(customMatch.convertedMarks) : '—'}
                                    </td>
                                  );
                                })}
                                <td className="py-2 px-1 text-center font-mono text-[10px] font-bold tabular-nums border border-outline-variant/20 bg-slate-50">
                                  {formatCleanMark(stuSub.total)}
                                </td>
                                <td
                                  className={`py-2 px-1 text-center font-mono text-[10px] font-bold border border-outline-variant/20 ${
                                    stuSub.isPassed ? 'text-emerald-700' : 'text-red-700'
                                  }`}
                                >
                                  {isTabMarksOnly ? (stuSub.isPassed ? 'P' : 'F') : stuSub.letterGrade}
                                </td>
                              </React.Fragment>
                            );
                          })}
                          <td className="py-2 px-2 text-center font-mono font-bold tabular-nums border border-outline-variant/20">
                            {row.totalObtained}/{row.totalFull}
                          </td>
                          {isTabMarksOnly ? (
                            <>
                              <td className="py-2 px-2 text-center font-mono font-bold tabular-nums text-primary-container border border-outline-variant/20">
                                {row.percentage}%
                              </td>
                              <td className="py-2 px-2 text-center border border-outline-variant/20">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    row.isPassed ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
                                  }`}
                                >
                                  {row.isPassed ? 'Passed' : 'Failed'}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center border border-outline-variant/20 font-mono text-[11px] whitespace-nowrap">
                                <span className="font-bold text-primary">#{row.classRank}</span>
                                <span className="text-[10px] text-on-surface-variant ml-1">(Sec #{row.sectionRank})</span>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-2 px-2 text-center font-mono tabular-nums text-on-surface-variant border border-outline-variant/20">
                                {row.gpaWithoutFourth.toFixed(2)}
                              </td>
                              <td className="py-2 px-2 text-center font-mono tabular-nums text-emerald-800 font-semibold border border-outline-variant/20">
                                {row.fourthBonus > 0 ? `+${row.fourthBonus.toFixed(2)}` : '0.00'}
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-bold text-primary-container tabular-nums text-xs border border-outline-variant/20">
                                {row.finalGPA.toFixed(2)}
                              </td>
                              <td className="py-2 px-2 text-center font-bold border border-outline-variant/20">
                                <span className={row.finalGrade === 'F' ? 'text-red-700 font-extrabold' : ''}>
                                  {row.finalGrade}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center border border-outline-variant/20">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    row.isPassed ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
                                  }`}
                                >
                                  {row.isPassed ? 'Passed' : 'Failed'}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center border border-outline-variant/20 font-mono text-[11px] whitespace-nowrap">
                                <span className="font-bold text-primary">#{row.classRank}</span>
                                <span className="text-[10px] text-on-surface-variant ml-1">(Sec #{row.sectionRank})</span>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-amber-50/80 border-t-2 border-slate-400 font-bold text-[11px]">
                        <td colSpan={3} className="py-2 px-3 border border-outline-variant/30 text-slate-900 uppercase tracking-wider">
                          Highest in Subject (Cohort Max)
                        </td>
                        {cohortSubjectsList.map((colSub) => {
                          const maxTotal = cohortSubjectHighestMarks[colSub.code];
                          if (colSub.isPaired) {
                            return (
                              <React.Fragment key={colSub.code}>
                                {colSub.pairedLeadCols > 0 && (
                                  <td
                                    colSpan={colSub.pairedLeadCols}
                                    className="py-2 px-1 text-center font-mono text-[10px] border border-outline-variant/30 text-slate-400"
                                  >
                                    —
                                  </td>
                                )}
                                <td className="py-2 px-1 text-center font-mono text-[10px] font-extrabold tabular-nums border border-outline-variant/30 text-primary-container bg-amber-100/70">
                                  {maxTotal !== undefined ? maxTotal : '—'}
                                </td>
                                <td
                                  colSpan={isTabMarksOnly ? 1 : 2}
                                  className="py-2 px-1 text-center font-mono text-[10px] border border-outline-variant/30 text-slate-500"
                                >
                                  Max
                                </td>
                              </React.Fragment>
                            );
                          }
                          const leadCols =
                            (colSub.hasCq ? 1 : 0) +
                            (colSub.hasMcq ? 1 : 0) +
                            (colSub.hasPrac ? 1 : 0) +
                            (colSub.hasConvertedSub ? 1 : 0) +
                            (colSub.hasCt ? 1 : 0) +
                            colSub.activeCustom.length;
                          return (
                            <React.Fragment key={colSub.code}>
                              {leadCols > 0 && (
                                <td
                                  colSpan={leadCols}
                                  className="py-2 px-1 text-center font-mono text-[10px] border border-outline-variant/30 text-slate-400"
                                >
                                  —
                                </td>
                              )}
                              <td className="py-2 px-1 text-center font-mono text-[10px] font-extrabold tabular-nums border border-outline-variant/30 text-primary-container bg-amber-100/70">
                                {maxTotal !== undefined ? maxTotal : '—'}
                              </td>
                              <td className="py-2 px-1 text-center font-mono text-[10px] border border-outline-variant/30 text-slate-500">
                                Max
                              </td>
                            </React.Fragment>
                          );
                        })}
                        <td className="py-2 px-2 text-center font-mono font-extrabold tabular-nums border border-outline-variant/30 text-primary-container">
                          {cohortHighestGrandTotal}
                        </td>
                        {isTabMarksOnly ? (
                          <td colSpan={3} className="py-2 px-2 text-center font-mono text-[10px] border border-outline-variant/30 text-slate-600">
                            Top Total
                          </td>
                        ) : (
                          <>
                            <td colSpan={2} className="py-2 px-2 border border-outline-variant/30" />
                            <td className="py-2 px-2 text-center font-mono font-extrabold tabular-nums border border-outline-variant/30 text-primary-container">
                              {cohortHighestGpa.toFixed(2)}
                            </td>
                            <td colSpan={3} className="py-2 px-2 text-center font-mono text-[10px] border border-outline-variant/30 text-slate-600">
                              Cohort Max
                            </td>
                          </>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {showPrintableTrSheet && (
                <div className="pt-10 pb-2 px-4 flex flex-wrap justify-around items-end gap-6 border-t border-outline-variant/25 mt-6 text-xs">
                  {signatories
                    .filter((s) => s.enabled)
                    .map((sig) => (
                      <div key={sig.id} className="text-center">
                        <div className="w-36 border-b border-black mb-1 h-8 flex items-end justify-center">
                          <span className="font-serif italic text-[11px] text-slate-700">{sig.name}</span>
                        </div>
                        <span className="font-bold text-[10px] block">{sig.title}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: CUSTOM MARKSHEET STUDIO */}
      {subTab === 'stationery-signatories' && (
        <MarksheetDesignerPanel
          key={currentExam.id}
          currentExam={currentExam}
          allExams={exams}
          students={students}
          subjects={subjects}
          markEntries={markEntries}
          teachers={teachers}
          academicClasses={academicClasses}
          cmsConfig={cmsConfig}
          combinePairedPapers={combinePairedPapers}
          rankedMap={rankedMap}
          selectedStudentId={previewStudentId}
          onChangeStudentId={setPreviewStudentId}
          onUpdateExam={(id, updates) => {
            updateExam(id, updates);
            if (id === currentExam.id) {
              if (updates.stationeryMode) setStationeryMode(updates.stationeryMode);
              if (updates.marksheetBgUrl !== undefined) setCustomBgUrl(updates.marksheetBgUrl || '');
              if (updates.signatories) setSignatories(updates.signatories);
            }
          }}
          onUpdateCMSConfig={(updates) => updateCMSConfig(updates)}
          onToast={showToast}
        />
      )}

      {/* SUB-TAB 6: A4 MARKSHEET LIVE PREVIEW */}
      {subTab === 'preview-marksheet' && compiledResult && (
        <div className="space-y-6 marksheet-print-host">
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-col sm:flex-row items-center justify-between gap-4 no-print">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-on-surface-variant">Candidate:</span>
              <select
                value={previewStudentId}
                onChange={(e) => {
                  const nextStuId = e.target.value;
                  setPreviewStudentId(nextStuId);
                  const nextStu = students.find((s) => s.id === nextStuId);
                  if (nextStu) {
                    handleGeneratePreviewQr(getPreviewCompiledResult(nextStu));
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.className} ({s.sectionName}) · Roll #{s.rollNumber} - {s.fullName} ({s.group})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDownloadingPreviewPdf}
                onClick={async () => {
                  if (!previewSheetRef.current) return;
                  setIsDownloadingPreviewPdf(true);
                  try {
                    await downloadMarksheetAsPdf(
                      previewSheetRef.current,
                      `Marksheet_${compiledResult.systemId}_${compiledResult.examTitle}`
                    );
                  } finally {
                    setIsDownloadingPreviewPdf(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold text-xs shadow-md disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isDownloadingPreviewPdf ? 'Generating PDF...' : 'Download A4 PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  printMarksheetDocument(
                    `Marksheet - ${compiledResult.studentName} (${compiledResult.systemId})`
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-on-surface font-bold text-xs shadow-xs cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Official Marksheet (A4)</span>
              </button>
            </div>
          </div>

          <div className="flex justify-center overflow-x-auto pb-2 marksheet-print-scroll">
            <MarksheetDocument
              sheetRef={previewSheetRef}
              result={compiledResult}
              exam={currentExam}
              student={selectedStudentForPreview}
              academicClasses={academicClasses}
              cmsConfig={cmsConfig}
              qrCodeDataUrl={previewQr}
              bgUrlOverride={customBgUrl}
              stationeryModeOverride={stationeryMode}
              signatoriesOverride={signatories}
              subjectHighestMarksOverride={computeSubjectHighestMarksMap(
                rankedExamResults.filter((r) => r.className === compiledResult.className)
              )}
            />
          </div>
        </div>
      )}

      {/* ADMIN PUBLIC RESULT PREVIEW MODAL (TEST IN DRAFT OR PUBLISHED) */}
      {showPublicPreviewModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-outline-variant/30 overflow-hidden text-xs">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/20 bg-surface-container-low/50">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-on-surface">
                    Admin Result Verification Preview — {currentExam.title}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                      currentExam.status === 'Published'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {currentExam.status} Mode
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  Inspect how any candidate&apos;s result looks before publishing live to the public portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPublicPreviewModal(false)}
                className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {(() => {
                const pvClsObj = findAcademicClassForContext(
                  academicClasses,
                  publicPreviewClass,
                  currentExam?.academicYear || defaultSessionYear,
                  instituteRules
                );
                const pvGroups = getClassSelectableGroups(pvClsObj);
                const pvHasGroups = Boolean(pvClsObj && classSupportsGroups(pvClsObj) && pvGroups.length > 0);
                const pvSections = pvClsObj
                  ? getEffectiveSectionsForClassGroup(
                      pvClsObj,
                      (publicPreviewGroup || 'All') as AcademicGroup | 'All'
                    ).filter((s) => s && s !== 'Common')
                  : [];
                const pvHasSections = Boolean(
                  pvClsObj && pvClsObj.hasSections !== false && pvSections.length > 0
                );

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Class</label>
                      <select
                        value={publicPreviewClass}
                        onChange={(e) => {
                          setPublicPreviewClass(e.target.value);
                          setPublicPreviewGroup('');
                          setPublicPreviewSection('');
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                      >
                        <option value="">All Classes</option>
                        {markEntryClasses.map((c) => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    {pvHasGroups && (
                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">Group</label>
                        <select
                          value={publicPreviewGroup}
                          onChange={(e) => {
                            setPublicPreviewGroup(e.target.value);
                            setPublicPreviewSection('');
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                        >
                          <option value="">All Groups</option>
                          {pvGroups.map((grp) => (
                            <option key={grp} value={grp}>{grp}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {pvHasSections && (
                      <div>
                        <label className="block font-semibold text-on-surface-variant mb-1">Section</label>
                        <select
                          value={publicPreviewSection}
                          onChange={(e) => setPublicPreviewSection(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                        >
                          <option value="">All Sections</option>
                          {pvSections.map((sec) => (
                            <option key={sec} value={sec}>Section {sec}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className={!pvHasGroups && !pvHasSections ? 'lg:col-span-3' : (!pvHasGroups || !pvHasSections) ? 'lg:col-span-2' : ''}>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Search Roll #, System ID or Student Name
                      </label>
                      <div className="relative flex items-center">
                        <Search className="w-3.5 h-3.5 absolute left-3 text-on-surface-variant" />
                        <input
                          type="text"
                          placeholder="Enter Roll # (e.g. 1), System ID or Name..."
                          value={publicPreviewQuery}
                          onChange={(e) => setPublicPreviewQuery(e.target.value)}
                          className="w-full pl-8 pr-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-medium"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const pq = publicPreviewQuery.trim().toLowerCase();
                const matches = students
                  .filter((s) => {
                    if (s.status !== 'Active') return false;
                    if (publicPreviewClass && s.className !== publicPreviewClass) return false;
                    if (publicPreviewGroup && (s.group || 'General') !== publicPreviewGroup) return false;
                    if (publicPreviewSection && (s.sectionName || 'Common') !== publicPreviewSection) return false;
                    if (!pq) return true;
                    return (
                      s.fullName.toLowerCase().includes(pq) ||
                      (s.systemId || '').toLowerCase().includes(pq) ||
                      String(s.rollNumber) === pq
                    );
                  })
                  .slice(0, 12);

                const activePreviewStu = matches[0];
                const activePreviewRes = activePreviewStu
                  ? getPreviewCompiledResult(activePreviewStu)
                  : null;
                const activeMarksOnly = activePreviewRes
                  ? resolveExamGradingMode(currentExam, activePreviewRes.className) === 'marks-only'
                  : false;

                if (matches.length === 0) {
                  return (
                    <div className="p-8 rounded-2xl bg-surface-container-low/50 text-center text-on-surface-variant">
                      No matching active students found.
                    </div>
                  );
                }

                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-1.5">
                      {matches.map((stu, idx) => (
                        <button
                          key={stu.id}
                          type="button"
                          onClick={() => setPublicPreviewQuery(stu.systemId || stu.fullName)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            idx === 0
                              ? 'bg-primary-container text-on-primary border-primary-container'
                              : 'bg-surface-container-low text-on-surface border-outline-variant/30 hover:bg-surface-container'
                          }`}
                        >
                          {stu.className} {stu.group && stu.group !== 'General' ? `(${stu.group})` : ''} {stu.sectionName && stu.sectionName !== 'Common' ? `[${stu.sectionName}]` : ''} #{stu.rollNumber} · {stu.fullName}
                        </button>
                      ))}
                    </div>

                    {activePreviewStu && activePreviewRes && (
                      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-low/30 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-3">
                          <div>
                            <div className="font-bold text-sm text-on-surface">
                              {activePreviewRes.studentName} (Roll #{activePreviewRes.rollNumber} · {activePreviewRes.systemId})
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              {activePreviewRes.className} · {formatGroupSectionDisplay(activePreviewRes.group, activePreviewRes.sectionName)}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono">
                            <span className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/25 font-bold">
                              Total: {activePreviewRes.totalMarksObtained}/{activePreviewRes.totalFullMarks} ({activePreviewRes.percentage ?? 0}%)
                            </span>
                            {!activeMarksOnly && (
                              <span className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/25 font-bold text-primary-container">
                                GPA: {activePreviewRes.finalGPA.toFixed(2)} ({activePreviewRes.finalLetterGrade})
                              </span>
                            )}
                            <span
                              className={`px-2.5 py-1 rounded-lg font-bold ${
                                activePreviewRes.isPassed
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {activePreviewRes.isPassed ? 'PASSED' : 'FAILED'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewStudentId(activePreviewStu.id);
                                handleGeneratePreviewQr(activePreviewRes);
                                setShowPublicPreviewModal(false);
                                setSubTab('preview-marksheet');
                              }}
                              className="px-3 py-1 rounded-lg bg-secondary text-on-secondary font-bold cursor-pointer"
                            >
                              Open Full A4 Marksheet
                            </button>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead>
                              <tr className="bg-white border-b border-outline-variant/20 text-on-surface-variant">
                                <th className="py-2 px-2.5 font-semibold">Subject</th>
                                <th className="py-2 px-2.5 text-center font-semibold">Total</th>
                                {!activeMarksOnly && (
                                  <>
                                    <th className="py-2 px-2.5 text-center font-semibold">GP</th>
                                    <th className="py-2 px-2.5 text-center font-semibold">Grade</th>
                                  </>
                                )}
                                <th className="py-2 px-2.5 text-center font-semibold">Result</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-outline-variant/15">
                              {activePreviewRes.subjects.map((sub) => (
                                <tr key={sub.subjectCode} className="bg-white/70">
                                  <td className="py-1.5 px-2.5 font-semibold">
                                    {sub.subjectName} <span className="font-mono text-on-surface-variant">({sub.subjectCode})</span>
                                    {sub.combinedPapers && sub.combinedPapers.length > 1 && (
                                      <span className="block text-[10px] text-indigo-700 font-mono">
                                        {sub.combinedPapers.map((p) => `${p.subjectCode}: ${p.isAbsent ? 'AB' : p.total}`).join(' + ')}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center font-mono font-bold">
                                    {sub.isAbsent ? 'AB' : `${sub.total}/${sub.fullMarks}`}
                                  </td>
                                  {!activeMarksOnly && (
                                    <>
                                      <td className="py-1.5 px-2.5 text-center font-mono">{sub.gradePoint.toFixed(1)}</td>
                                      <td className="py-1.5 px-2.5 text-center font-bold">{sub.letterGrade}</td>
                                    </>
                                  )}
                                  <td className="py-1.5 px-2.5 text-center">
                                    <span className={sub.isPassed ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
                                      {sub.isPassed ? 'Passed' : 'Failed'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* PULL FROM ATTENDANCE MODAL */}
      {pullAttModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-outline-variant/20 bg-surface-container-low/40">
              <div className="flex items-center gap-2">
                <CalendarCheck2 className="w-5 h-5 text-sky-700" />
                <div>
                  <h3 className="text-sm font-bold text-on-surface">
                    Pull Attendance Marks
                  </h3>
                  <p className="text-[11px] text-on-surface-variant">
                    {effectiveMarkClass} {effectiveMarkSection && effectiveMarkSection !== 'Common' ? `· Sec ${effectiveMarkSection}` : ''} — {currentSubject?.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPullAttModalOpen(false)}
                className="p-1 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Target Mark Head
                </label>
                <select
                  value={pullAttTargetCustomId}
                  onChange={(e) => setPullAttTargetCustomId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  {activeCustomHeads.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} (Max {c.fullMarks})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={pullAttFromDate}
                    onChange={(e) => setPullAttFromDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={pullAttToDate}
                    onChange={(e) => setPullAttToDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
              </div>
              <div className="space-y-2 rounded-xl bg-sky-50/60 border border-sky-200/80 p-3">
                <label className="flex items-center gap-2 font-semibold text-sky-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pullAttCountLate}
                    onChange={(e) => setPullAttCountLate(e.target.checked)}
                    className="w-4 h-4 rounded text-sky-700"
                  />
                  <span>Count Late days as Present</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-sky-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pullAttCountLeave}
                    onChange={(e) => setPullAttCountLeave(e.target.checked)}
                    className="w-4 h-4 rounded text-sky-700"
                  />
                  <span>Count Approved Leave days as Present</span>
                </label>
              </div>
              <p className="text-[11px] text-on-surface-variant leading-relaxed">
                This fills <strong>draft marks</strong> from the Daily Attendance register (skipping holidays). Nothing is saved until you review and click <strong>Save Entered Marks</strong>.
              </p>
              {pullAttSummary && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold text-[11px]">
                  {pullAttSummary}
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-outline-variant/20 flex items-center justify-end gap-2 bg-surface-container-low/30">
              <button
                type="button"
                onClick={() => setPullAttModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={pullAttLoading || !pullAttTargetCustomId}
                onClick={handleRunPullAttendance}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {pullAttLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{pullAttLoading ? 'Calculating...' : 'Calculate & Fill Marks'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
