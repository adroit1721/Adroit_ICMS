'use client';

import { useState, useEffect, useRef } from 'react';
import {
  AcademicClass,
  BdBoardColumnWidths,
  BdBoardGeometryConfig,
  BioTableCellSchema,
  BioTableRowSchema,
  CMSConfig,
  Exam,
  ExamResultRecord,
  MarkEntry,
  MarksheetCustomField,
  MarksheetCustomTextBlock,
  MarksheetFontId,
  MarksheetLabelsConfig,
  MarksheetLabelStyle,
  MarksheetSectionId,
  MarksheetTableColumnKey,
  MarksheetTemplate,
  MarksTableGroupHeaderSchema,
  NamedMarksheetPreset,
  Signatory,
  Student,
  StudentMarksheetMeta,
  Subject,
  Teacher,
} from '@/lib/types';
import { compileStudentExamRecord } from '@/lib/grading-engine';
import { computeSubjectHighestMarksMap } from '@/lib/exam-reports';
import { generateQrDataUrl } from '@/lib/qr';
import { downloadMarksheetAsPdf, printMarksheetDocument } from '@/lib/marksheet-pdf';
import { MARKSHEET_FONT_OPTIONS } from '@/lib/marksheet-fonts';
import { MAIL_MERGE_TOKENS, buildMailMergeContext } from '@/lib/mail-merge';
import {
  createDefaultBioMatrixRows,
  createDefaultMarksGroupHeaders,
  createUid,
} from '@/lib/custom-table-utils';
import MediaUploadInput from '@/components/admin/MediaUploadInput';
import CustomTableComposer from '@/components/admin/CustomTableComposer';
import MarksheetDocument, {
  DEFAULT_BD_BOARD_GEOMETRY,
  DEFAULT_MARKSHEET_LABELS,
  DEFAULT_MARKSHEET_SECTION_ORDER,
  DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER,
  resolveMarksheetTemplate,
  ResolvedMarksheetTemplate,
} from '@/components/common/MarksheetDocument';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  CheckCircle2,
  Columns3,
  Copy,
  CopyCheck,
  Download,
  Eye,
  FileText,
  Grid2x2Plus,
  Layers,
  MousePointerClick,
  Palette,
  Plus,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Save,
  Sparkles,
  Stamp,
  TableProperties,
  Trash2,
  Type,
  UserCheck,
} from 'lucide-react';

interface MarksheetDesignerPanelProps {
  currentExam: Exam;
  allExams: Exam[];
  students: Student[];
  subjects: Subject[];
  markEntries: MarkEntry[];
  teachers: Teacher[];
  academicClasses?: AcademicClass[];
  cmsConfig: CMSConfig;
  combinePairedPapers: boolean;
  rankedMap: Map<string, ExamResultRecord>;
  selectedStudentId: string;
  onChangeStudentId: (studentId: string) => void;
  onUpdateExam: (id: string, updates: Partial<Exam>) => void;
  onUpdateCMSConfig?: (updates: Partial<CMSConfig>) => void;
  onToast: (msg: string) => void;
}

const ACCENT_PRESETS = [
  { label: 'Board Navy', hex: '#1e3a5f' },
  { label: 'Crimson Board', hex: '#9a3412' },
  { label: 'Royal Blue', hex: '#004f7b' },
  { label: 'Emerald Seal', hex: '#005236' },
  { label: 'Slate Classic', hex: '#1e293b' },
  { label: 'Gold & Burgundy', hex: '#781f00' },
];

const SECTION_DISPLAY_NAMES: Record<MarksheetSectionId, string> = {
  header: 'Institution Crest & Exam Header',
  bio: 'Candidate Bio & Grading Scale',
  table: 'Subject Marks & Grades Table',
  summary: 'Total Score, GPA & Merit Summary',
  attendance: 'Attendance, Conduct & Teacher Remark',
  'custom-blocks': 'Custom Tables & Rich Text Notes',
  signatures: 'QR Verification & Signatories',
};

const TABLE_COLUMN_DISPLAY_NAMES: Record<MarksheetTableColumnKey, string> = {
  sl: 'SL. No.',
  code: 'Sub. Code',
  subject: 'Subject Name & Paper',
  full: 'Full Marks',
  pass: 'Pass Marks',
  cq: 'CQ / Written',
  mcq: 'MCQ Marks',
  prac: 'Practical',
  convertedSubtotal: 'Converted Subtotal',
  ct: 'CT Marks',
  components: 'Component Split (CQ/MCQ/Prac/Conv/CT)',
  total: 'Total Marks',
  highest: 'Highest Mark (Cohort Max)',
  gp: 'Grade Point (GP)',
  grade: 'Letter Grade',
};

const ALL_COLUMN_KEYS: MarksheetTableColumnKey[] = [
  'sl',
  'code',
  'subject',
  'full',
  'pass',
  'cq',
  'mcq',
  'prac',
  'convertedSubtotal',
  'ct',
  'components',
  'total',
  'highest',
  'gp',
  'grade',
];

const SPLIT_MARKS_COLUMNS: MarksheetTableColumnKey[] = [
  'sl',
  'code',
  'subject',
  'full',
  'cq',
  'mcq',
  'prac',
  'convertedSubtotal',
  'ct',
  'total',
  'grade',
  'gp',
];

const BIO_TOKEN_CHIPS = [
  '{{studentName}}',
  '{{fatherName}}',
  '{{motherName}}',
  '{{className}}',
  '{{sectionName}}',
  '{{group}}',
  '{{rollNumber}}',
  '{{registrationNumber}}',
  '{{systemId}}',
  '{{dateOfBirth}}',
  '{{academicYear}}',
  '{{studentType}}',
  '{{classRank}}',
];

export default function MarksheetDesignerPanel({
  currentExam,
  allExams,
  students,
  subjects,
  markEntries,
  teachers,
  academicClasses,
  cmsConfig,
  combinePairedPapers,
  rankedMap,
  selectedStudentId,
  onChangeStudentId,
  onUpdateExam,
  onUpdateCMSConfig,
  onToast,
}: MarksheetDesignerPanelProps) {
  const [studioSection, setStudioSection] = useState<
    'design' | 'labels' | 'bio-grid' | 'columns' | 'custom-fields' | 'signatories'
  >('design');
  const [isInlineEditMode, setIsInlineEditMode] = useState<boolean>(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [showDatasetJson, setShowDatasetJson] = useState<boolean>(false);
  const [tokenSyntax, setTokenSyntax] = useState<'curly' | 'hash'>('curly');
  const studioSheetRef = useRef<HTMLDivElement | null>(null);

  const [stationeryMode, setStationeryMode] = useState<'full-design' | 'pre-printed-overlay'>(
    currentExam.stationeryMode || 'full-design'
  );
  const [bgUrl, setBgUrl] = useState(currentExam.marksheetBgUrl || '');
  const [bgPublicId, setBgPublicId] = useState(currentExam.marksheetBgPublicId || '');
  const [signatories, setSignatories] = useState<Signatory[]>(currentExam.signatories || []);
  const [template, setTemplate] = useState<ResolvedMarksheetTemplate>(() => {
    const resolved = resolveMarksheetTemplate(currentExam.marksheetTemplate);
    if (!resolved.watermarkLogoUrl && !resolved.pageBackgroundUrl && currentExam.marksheetBgUrl) {
      return {
        ...resolved,
        watermarkLogoUrl: currentExam.marksheetBgUrl,
        watermarkLogoPublicId: currentExam.marksheetBgPublicId || '',
      };
    }
    return resolved;
  });
  const [metaMap, setMetaMap] = useState<Record<string, StudentMarksheetMeta>>(
    () => currentExam.studentMarksheetMeta || {}
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [autoFillAttChecked, setAutoFillAttChecked] = useState(false);
  const [attFromDate, setAttFromDate] = useState(() => {
    const yr = new Date().getFullYear();
    return `${yr}-01-01`;
  });
  const [attToDate, setAttToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attSyncBusy, setAttSyncBusy] = useState(false);

  // Reusable named preset state (centrally stored in CMSConfig.customMarksheetPresets)
  const [savedPresets, setSavedPresets] = useState<NamedMarksheetPreset[]>(
    () => cmsConfig.customMarksheetPresets || []
  );
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetDescInput, setPresetDescInput] = useState('');
  const [activeBioTokenCellId, setActiveBioTokenCellId] = useState<string | null>(null);

  useEffect(() => {
    setSavedPresets(cmsConfig.customMarksheetPresets || []);
  }, [cmsConfig.customMarksheetPresets]);

  // Custom field creator state
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldScope, setNewFieldScope] = useState<'exam-wide' | 'per-student'>('per-student');
  const [newFieldPlacement, setNewFieldPlacement] = useState<'student-grid' | 'footer-notes'>(
    'student-grid'
  );
  const [newFieldDefault, setNewFieldDefault] = useState('');

  // Custom rich text block creator state
  const [newBlockTitle, setNewBlockTitle] = useState('');
  const [newBlockContent, setNewBlockContent] = useState('');
  const [newBlockPlacement, setNewBlockPlacement] = useState<
    MarksheetCustomTextBlock['placement']
  >('above-signatures');
  const [newBlockAlign, setNewBlockAlign] = useState<'left' | 'center' | 'right'>('left');
  const [newBlockBordered, setNewBlockBordered] = useState<boolean>(true);

  const eligibleCandidates =
    currentExam.targetClasses && currentExam.targetClasses.length > 0
      ? students.filter((s) => currentExam.targetClasses!.includes(s.className))
      : students;
  const activeStudent =
    eligibleCandidates.find((s) => s.id === selectedStudentId) ||
    eligibleCandidates[0] ||
    students[0] ||
    null;

  const activeResult = activeStudent
    ? (currentExam.savedTabulation?.records || []).find(
        (r) => r.studentId === activeStudent.id || r.systemId === activeStudent.systemId
      ) ||
      rankedMap.get(activeStudent.id) ||
      compileStudentExamRecord(activeStudent, currentExam, subjects, markEntries, {
        combinePairedPapers,
      })
    : null;

  const activeResultId = activeResult?.id;
  const activeResultSystemId = activeResult?.systemId;

  useEffect(() => {
    if (!activeResultId || !activeResultSystemId) return;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://portal.institute.edu';
    generateQrDataUrl(
      `${origin}/academics?verify=${activeResultId}&sysId=${activeResultSystemId}`
    ).then(setQrDataUrl);
  }, [activeResultId, activeResultSystemId]);

  const activeStudentMeta: StudentMarksheetMeta =
    (activeStudent && metaMap[activeStudent.id]) || {};

  const updateActiveStudentMeta = (patch: Partial<StudentMarksheetMeta>) => {
    if (!activeStudent) return;
    setMetaMap((prev) => ({
      ...prev,
      [activeStudent.id]: {
        ...(prev[activeStudent.id] || {}),
        ...patch,
      },
    }));
  };

  const updateActiveStudentCustomVal = (fieldId: string, val: string) => {
    if (!activeStudent) return;
    setMetaMap((prev) => ({
      ...prev,
      [activeStudent.id]: {
        ...(prev[activeStudent.id] || {}),
        customValues: {
          ...(prev[activeStudent.id]?.customValues || {}),
          [fieldId]: val,
        },
      },
    }));
  };

  const updateLabel = (key: keyof MarksheetLabelsConfig, value: string) => {
    setTemplate((prev) => ({
      ...prev,
      labels: {
        ...prev.labels,
        [key]: value,
      },
    }));
  };

  const updateLabelStyle = (boxKey: string, patch: Partial<MarksheetLabelStyle>) => {
    setTemplate((prev) => ({
      ...prev,
      labelStyles: {
        ...prev.labelStyles,
        [boxKey]: {
          ...(prev.labelStyles[boxKey] || {}),
          ...patch,
        },
      },
    }));
  };

  const restoreHiddenBox = (boxKey: string) => {
    setTemplate((prev) => {
      const next = { ...prev.labelStyles };
      if (next[boxKey]) {
        next[boxKey] = { ...next[boxKey], hidden: false };
      }
      return { ...prev, labelStyles: next };
    });
  };

  const restoreAllHiddenBoxes = () => {
    setTemplate((prev) => {
      const next: Record<string, MarksheetLabelStyle> = {};
      for (const [k, v] of Object.entries(prev.labelStyles || {})) {
        next[k] = { ...v, hidden: false };
      }
      return { ...prev, labelStyles: next };
    });
    onToast('Restored all hidden marksheet text boxes.');
  };

  const updateTemplateField = (patch: Partial<MarksheetTemplate>) => {
    setTemplate((prev) => ({
      ...prev,
      ...patch,
      labels: patch.labels ? { ...prev.labels, ...patch.labels } : prev.labels,
      bdBoardGeometry: patch.bdBoardGeometry
        ? {
            ...prev.bdBoardGeometry,
            ...patch.bdBoardGeometry,
            columnWidths: {
              ...prev.bdBoardGeometry.columnWidths,
              ...(patch.bdBoardGeometry.columnWidths || {}),
            },
          }
        : prev.bdBoardGeometry,
    }));
  };

  const updateBdGeometry = (patch: Partial<BdBoardGeometryConfig>) => {
    setTemplate((prev) => ({
      ...prev,
      bdBoardGeometry: {
        ...prev.bdBoardGeometry,
        ...patch,
        columnWidths: {
          ...prev.bdBoardGeometry.columnWidths,
          ...(patch.columnWidths || {}),
        },
      },
    }));
  };

  const updateBdColumnWidth = (col: keyof BdBoardColumnWidths, widthPx: number) => {
    setTemplate((prev) => ({
      ...prev,
      bdBoardGeometry: {
        ...prev.bdBoardGeometry,
        columnWidths: {
          ...prev.bdBoardGeometry.columnWidths,
          [col]: widthPx,
        },
      },
    }));
  };

  const resetBdBoardDefaults = () => {
    setTemplate((prev) => ({
      ...prev,
      headerSubtitle: 'ACADEMIC TRANSCRIPT',
      bdBoardGeometry: {
        ...DEFAULT_BD_BOARD_GEOMETRY,
        columnWidths: { ...DEFAULT_BD_BOARD_GEOMETRY.columnWidths },
      },
      labels: {
        ...prev.labels,
        serialPrefixLabel: DEFAULT_MARKSHEET_LABELS.serialPrefixLabel,
        studentIdPrefixLabel: DEFAULT_MARKSHEET_LABELS.studentIdPrefixLabel,
        scaleLetterGradeLabel: DEFAULT_MARKSHEET_LABELS.scaleLetterGradeLabel,
        scaleIntervalLabel: DEFAULT_MARKSHEET_LABELS.scaleIntervalLabel,
        scaleGradePointLabel: DEFAULT_MARKSHEET_LABELS.scaleGradePointLabel,
        bdNameLabel: DEFAULT_MARKSHEET_LABELS.bdNameLabel,
        bdFatherLabel: DEFAULT_MARKSHEET_LABELS.bdFatherLabel,
        bdMotherLabel: DEFAULT_MARKSHEET_LABELS.bdMotherLabel,
        bdDobLabel: DEFAULT_MARKSHEET_LABELS.bdDobLabel,
        bdRegLabel: DEFAULT_MARKSHEET_LABELS.bdRegLabel,
        bdStudentTypeLabel: DEFAULT_MARKSHEET_LABELS.bdStudentTypeLabel,
        bdClassLabel: DEFAULT_MARKSHEET_LABELS.bdClassLabel,
        bdSectionLabel: DEFAULT_MARKSHEET_LABELS.bdSectionLabel,
        bdGroupLabel: DEFAULT_MARKSHEET_LABELS.bdGroupLabel,
        bdRollLabel: DEFAULT_MARKSHEET_LABELS.bdRollLabel,
        bdSessionLabel: DEFAULT_MARKSHEET_LABELS.bdSessionLabel,
        bdMeritLabel: DEFAULT_MARKSHEET_LABELS.bdMeritLabel,
        slColLabel: DEFAULT_MARKSHEET_LABELS.slColLabel,
        codeColLabel: 'Sub. Code',
        subjectColLabel: 'Name of Subjects',
        fullColLabel: 'Full Marks',
        passColLabel: 'Pass Marks',
        ctColLabel: DEFAULT_MARKSHEET_LABELS.ctColLabel,
        cqColLabel: 'CQ / Written',
        mcqColLabel: DEFAULT_MARKSHEET_LABELS.mcqColLabel,
        pracColLabel: 'Prac.',
        totalColLabel: 'Total Marks',
        highestColLabel: DEFAULT_MARKSHEET_LABELS.highestColLabel,
        gradeColLabel: 'Letter Grade',
        gpColLabel: 'Grade Point',
        gpaWithoutFourthLabel: DEFAULT_MARKSHEET_LABELS.gpaWithoutFourthLabel,
        overallGpaLabel: DEFAULT_MARKSHEET_LABELS.overallGpaLabel,
        additionalSubjectHeader: DEFAULT_MARKSHEET_LABELS.additionalSubjectHeader,
        gpAboveTwoLabel: DEFAULT_MARKSHEET_LABELS.gpAboveTwoLabel,
        bdTotalMarksLabel: DEFAULT_MARKSHEET_LABELS.bdTotalMarksLabel,
        bdWorkingDaysLabel: DEFAULT_MARKSHEET_LABELS.bdWorkingDaysLabel,
        bdDaysPresentLabel: DEFAULT_MARKSHEET_LABELS.bdDaysPresentLabel,
        bdResultStatusLabel: DEFAULT_MARKSHEET_LABELS.bdResultStatusLabel,
        bdPassedValueText: DEFAULT_MARKSHEET_LABELS.bdPassedValueText,
        bdFailedValueText: DEFAULT_MARKSHEET_LABELS.bdFailedValueText,
        bdRemarksLabel: DEFAULT_MARKSHEET_LABELS.bdRemarksLabel,
        bdPublishDateLabel: DEFAULT_MARKSHEET_LABELS.bdPublishDateLabel,
        bdHeadSealSuffix: DEFAULT_MARKSHEET_LABELS.bdHeadSealSuffix,
      },
    }));
    onToast('Reset BD Board box sizes and text labels to official SSC defaults.');
  };

  const applyPreset = (
    preset:
      | 'bd-academic-transcript'
      | 'simple-table'
      | 'nctb-classic'
      | 'modern-editorial'
      | 'cadet-official'
      | 'compact-fit'
      | 'bd-board-transcript'
      | 'bd-school-term'
      | 'custom-builder'
  ) => {
    if (preset === 'bd-academic-transcript') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'bd-academic-transcript',
        bioLayoutStyle: 'board-colon',
        headerLayout: 'centered',
        headerSubtitle: 'ACADEMIC TRANSCRIPT',
        density: 'balanced',
        pageMarginMm: 7,
        fontScale: 0.94,
        borderStyle: 'classic-double',
        borderWidthPx: 4,
        borderRadiusPx: 2,
        accentColor: '#1e3a5f',
        fontFamily: 'serif',
        headingFont: 'lora',
        bodyFont: 'lora',
        sideBySideBioAndScale: true,
        showSlCol: true,
        showSubjectCode: true,
        showFullMarksCol: true,
        showPassMarksCol: false,
        showGradePointCol: true,
        showDateOfBirth: true,
        showGradingScale: true,
        separateFourthSubjectRow: true,
        showCoreGpaAndBonus: true,
        showWorkingDaysBox: true,
        showDaysPresentBox: true,
        showQrVerification: false,
        useCustomBioMatrix: false,
        tableColumnOrder: [...SPLIT_MARKS_COLUMNS],
        activeCustomPresetId: undefined,
        activeCustomPresetName: undefined,
      }));
    } else if (preset === 'custom-builder') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'custom-builder',
        bioLayoutStyle: 'table-formal',
        useCustomBioMatrix: true,
        bioMatrixRows:
          prev.bioMatrixRows.length > 0 ? prev.bioMatrixRows : createDefaultBioMatrixRows(),
        marksHeaderGroups:
          prev.marksHeaderGroups.length > 0
            ? prev.marksHeaderGroups
            : createDefaultMarksGroupHeaders(),
        tableColumnOrder: [...SPLIT_MARKS_COLUMNS],
        showSlCol: true,
        borderStyle: 'classic-double',
        borderWidthPx: 2,
        borderRadiusPx: 4,
      }));
      setStudioSection('bio-grid');
    } else if (preset === 'simple-table') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'simple-table',
        bioLayoutStyle: 'table-formal',
        headerLayout: 'centered',
        headerSubtitle: 'Academic Transcript & Official Marksheet',
        density: 'balanced',
        pageMarginMm: 8,
        fontScale: 0.98,
        borderStyle: 'modern-clean',
        borderWidthPx: 1,
        borderRadiusPx: 2,
        accentColor: '#1e293b',
        fontFamily: 'sans',
        headingFont: 'jakarta',
        bodyFont: 'jakarta',
        sideBySideBioAndScale: false,
        showSlCol: false,
        showSubjectCode: true,
        showFullMarksCol: true,
        showPassMarksCol: false,
        showGradePointCol: true,
        separateFourthSubjectRow: false,
        tableColumnOrder: [...DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER],
      }));
    } else if (preset === 'bd-board-transcript') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'bd-board-transcript',
        bioLayoutStyle: 'table-formal',
        headerLayout: 'centered',
        headerSubtitle: 'Academic Transcript',
        density: 'balanced',
        pageMarginMm: 8,
        fontScale: 0.98,
        borderStyle: 'ornate-guilloche',
        borderWidthPx: 4,
        borderRadiusPx: 4,
        accentColor: '#004f7b',
        fontFamily: 'serif',
        headingFont: 'cinzel',
        bodyFont: 'lora',
        sideBySideBioAndScale: true,
        showSubjectCode: true,
        showFullMarksCol: true,
        showPassMarksCol: true,
        showHighestMarksCol: true,
        showGradePointCol: true,
        separateFourthSubjectRow: true,
        tableColumnOrder: [...DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER],
      }));
    } else if (preset === 'bd-school-term') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'bd-school-term',
        bioLayoutStyle: 'table-formal',
        headerLayout: 'left-crest',
        headerSubtitle: 'Term Progress Report',
        density: 'balanced',
        pageMarginMm: 8,
        fontScale: 0.98,
        borderStyle: 'classic-double',
        borderWidthPx: 3,
        borderRadiusPx: 6,
        accentColor: '#9a3412',
        fontFamily: 'sans',
        headingFont: 'jakarta',
        bodyFont: 'jakarta',
        sideBySideBioAndScale: true,
        showSubjectCode: true,
        showFullMarksCol: true,
        showPassMarksCol: false,
        showHighestMarksCol: true,
        showGradePointCol: true,
        separateFourthSubjectRow: true,
        tableColumnOrder: [...DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER],
      }));
    } else if (preset === 'nctb-classic') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'nctb-classic',
        bioLayoutStyle: 'grid-compact',
        headerLayout: 'centered',
        density: 'balanced',
        pageMarginMm: 9,
        fontScale: 1,
        borderStyle: 'classic-double',
        borderWidthPx: 3,
        borderRadiusPx: 6,
        fontFamily: 'serif',
        headingFont: 'playfair',
        bodyFont: 'lora',
        sideBySideBioAndScale: true,
      }));
    } else if (preset === 'modern-editorial') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'modern-editorial',
        bioLayoutStyle: 'grid-compact',
        headerLayout: 'split-banner',
        density: 'balanced',
        pageMarginMm: 10,
        fontScale: 1,
        borderStyle: 'modern-clean',
        borderWidthPx: 2,
        borderRadiusPx: 14,
        fontFamily: 'sans',
        headingFont: 'jakarta',
        bodyFont: 'manrope',
        sideBySideBioAndScale: true,
      }));
    } else if (preset === 'cadet-official') {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'cadet-official',
        bioLayoutStyle: 'table-formal',
        headerLayout: 'centered',
        density: 'balanced',
        pageMarginMm: 8,
        fontScale: 0.98,
        borderStyle: 'diploma-crest',
        borderWidthPx: 4,
        borderRadiusPx: 4,
        accentColor: '#004f7b',
        fontFamily: 'serif',
        headingFont: 'cinzel',
        bodyFont: 'crimson',
        sideBySideBioAndScale: true,
        showHighestMarksCol: true,
        separateFourthSubjectRow: true,
      }));
    } else {
      setTemplate((prev) => ({
        ...prev,
        layoutPreset: 'compact-fit',
        bioLayoutStyle: 'grid-compact',
        headerLayout: 'left-crest',
        density: 'compact',
        pageMarginMm: 7,
        fontScale: 0.92,
        borderStyle: 'official-seal',
        borderWidthPx: 2,
        borderRadiusPx: 8,
        fontFamily: 'sans',
        headingFont: 'dm-sans',
        bodyFont: 'dm-sans',
        sideBySideBioAndScale: true,
      }));
    }
    onToast(`Applied "${preset}" marksheet layout preset.`);
  };

  const moveSectionOrder = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= template.sectionOrder.length) return;
    setTemplate((prev) => {
      const next = [...prev.sectionOrder];
      const [moved] = next.splice(index, 1);
      next.splice(nextIndex, 0, moved);
      return { ...prev, sectionOrder: next };
    });
  };

  const moveTableColumnOrder = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= template.tableColumnOrder.length) return;
    setTemplate((prev) => {
      const next = [...prev.tableColumnOrder];
      const [moved] = next.splice(index, 1);
      next.splice(nextIndex, 0, moved);
      return { ...prev, tableColumnOrder: next };
    });
  };

  const toggleTableColumnKey = (key: MarksheetTableColumnKey) => {
    setTemplate((prev) => {
      const exists = prev.tableColumnOrder.includes(key);
      if (exists) {
        if (prev.tableColumnOrder.length <= 2) return prev;
        return {
          ...prev,
          tableColumnOrder: prev.tableColumnOrder.filter((k) => k !== key),
          ...(key === 'sl' ? { showSlCol: false } : {}),
        };
      }
      return {
        ...prev,
        tableColumnOrder: [...prev.tableColumnOrder, key],
        ...(key === 'sl' ? { showSlCol: true } : {}),
      };
    });
  };

  const buildCleanTemplatePayload = (): MarksheetTemplate => ({
    orientation: template.orientation,
    layoutPreset: template.layoutPreset,
    bioLayoutStyle: template.bioLayoutStyle,
    headerLayout: template.headerLayout,
    density: template.density,
    pageMarginMm: template.pageMarginMm,
    fontScale: template.fontScale,
    borderWidthPx: template.borderWidthPx,
    borderRadiusPx: template.borderRadiusPx,
    sideBySideBioAndScale: template.sideBySideBioAndScale,
    autoFitSinglePage: template.autoFitSinglePage,
    sectionOrder: template.sectionOrder,
    tableColumnOrder: template.tableColumnOrder,
    marksHeaderGroups: template.marksHeaderGroups,
    useCustomBioMatrix: template.useCustomBioMatrix,
    bioMatrixRows: template.bioMatrixRows,
    customTableBlocks: template.customTableBlocks,
    borderStyle: template.borderStyle,
    accentColor: template.accentColor,
    fontFamily: template.fontFamily,
    headingFont: template.headingFont,
    bodyFont: template.bodyFont,
    pageBackgroundUrl: template.pageBackgroundUrl,
    pageBackgroundPublicId: template.pageBackgroundPublicId,
    pageBackgroundOpacity: template.pageBackgroundOpacity,
    watermarkLogoUrl: template.watermarkLogoUrl,
    watermarkLogoPublicId: template.watermarkLogoPublicId,
    watermarkScalePercent: template.watermarkScalePercent,
    watermarkOpacity: template.watermarkOpacity,
    watermarkBlendMode: template.watermarkBlendMode,
    boardTitle: template.boardTitle,
    headerSubtitle: template.headerSubtitle,
    boardUpazila: template.boardUpazila,
    boardDistrict: template.boardDistrict,
    boardSchoolCode: template.boardSchoolCode,
    serialPrefix: template.serialPrefix,
    publicationDate: template.publicationDate,
    defaultWorkingDays: template.defaultWorkingDays,
    showHeader: template.showHeader,
    showStudentPhoto: template.showStudentPhoto,
    showBanglaName: template.showBanglaName,
    showFatherMother: template.showFatherMother,
    showRollReg: template.showRollReg,
    showClassSectionGroup: template.showClassSectionGroup,
    showSystemId: template.showSystemId,
    showDateOfBirth: template.showDateOfBirth,
    showGradingScale: template.showGradingScale,
    showSlCol: template.showSlCol,
    showSubjectCode: template.showSubjectCode,
    showFullMarksCol: template.showFullMarksCol,
    showPassMarksCol: template.showPassMarksCol,
    showHighestMarksCol: template.showHighestMarksCol,
    showCombinedPaperDetails: template.showCombinedPaperDetails,
    combinedPaperDisplayMode: template.combinedPaperDisplayMode,
    showGradePointCol: template.showGradePointCol,
    separateFourthSubjectRow: template.separateFourthSubjectRow,
    showCoreGpaAndBonus: template.showCoreGpaAndBonus,
    showMeritRank: template.showMeritRank,
    showAttendanceConduct: template.showAttendanceConduct,
    showWorkingDaysBox: template.showWorkingDaysBox,
    showDaysPresentBox: template.showDaysPresentBox,
    showQrVerification: template.showQrVerification,
    labels: template.labels,
    labelStyles: template.labelStyles,
    customTextBlocks: template.customTextBlocks,
    customFields: template.customFields,
    bdBoardGeometry: template.bdBoardGeometry,
    activeCustomPresetId: template.activeCustomPresetId,
    activeCustomPresetName: template.activeCustomPresetName,
  });

  // Save/Apply/Delete named reusable presets
  const handleSaveAsNamedPreset = () => {
    const cleanName = presetNameInput.trim();
    if (!cleanName) {
      onToast('Enter a name for your custom preset before saving.');
      return;
    }
    const existing = savedPresets.find(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    const presetId = existing ? existing.id : createUid('mkpreset');
    const cleanTpl = buildCleanTemplatePayload();
    cleanTpl.activeCustomPresetId = presetId;
    cleanTpl.activeCustomPresetName = cleanName;

    const newPreset: NamedMarksheetPreset = {
      id: presetId,
      name: cleanName,
      description: presetDescInput.trim() || undefined,
      template: cleanTpl,
      updatedAt: new Date().toISOString(),
    };

    const nextPresets = existing
      ? savedPresets.map((p) => (p.id === existing.id ? newPreset : p))
      : [...savedPresets, newPreset];

    setSavedPresets(nextPresets);
    setTemplate((prev) => ({
      ...prev,
      activeCustomPresetId: presetId,
      activeCustomPresetName: cleanName,
    }));
    onUpdateCMSConfig?.({ customMarksheetPresets: nextPresets });
    setPresetNameInput('');
    setPresetDescInput('');
    onToast(`Saved reusable preset "${cleanName}" across all examinations.`);
  };

  const handleLoadNamedPreset = (preset: NamedMarksheetPreset) => {
    const resolved = resolveMarksheetTemplate({
      ...preset.template,
      activeCustomPresetId: preset.id,
      activeCustomPresetName: preset.name,
    });
    setTemplate(resolved);
    onToast(`Loaded custom preset "${preset.name}". Click Save Design to persist to exam.`);
  };

  const handleDuplicateNamedPreset = (preset: NamedMarksheetPreset) => {
    const dupId = createUid('mkpreset');
    const dupName = `${preset.name} (Copy)`;
    const dup: NamedMarksheetPreset = {
      ...preset,
      id: dupId,
      name: dupName,
      template: {
        ...preset.template,
        activeCustomPresetId: dupId,
        activeCustomPresetName: dupName,
      },
      updatedAt: new Date().toISOString(),
    };
    const nextPresets = [...savedPresets, dup];
    setSavedPresets(nextPresets);
    onUpdateCMSConfig?.({ customMarksheetPresets: nextPresets });
    onToast(`Duplicated preset as "${dupName}".`);
  };

  const handleDeleteNamedPreset = (presetId: string) => {
    const target = savedPresets.find((p) => p.id === presetId);
    const nextPresets = savedPresets.filter((p) => p.id !== presetId);
    setSavedPresets(nextPresets);
    onUpdateCMSConfig?.({ customMarksheetPresets: nextPresets });
    if (template.activeCustomPresetId === presetId) {
      setTemplate((prev) => ({
        ...prev,
        activeCustomPresetId: undefined,
        activeCustomPresetName: undefined,
      }));
    }
    onToast(`Deleted preset "${target?.name || presetId}".`);
  };

  const handleSaveToCurrentExam = () => {
    const syncedLegacyBgUrl = template.watermarkLogoUrl || bgUrl || '';
    const syncedLegacyBgPid = template.watermarkLogoPublicId || bgPublicId || '';
    onUpdateExam(currentExam.id, {
      stationeryMode,
      marksheetBgUrl: syncedLegacyBgUrl,
      marksheetBgPublicId: syncedLegacyBgPid,
      signatories,
      marksheetTemplate: buildCleanTemplatePayload(),
      studentMarksheetMeta: metaMap,
    });
    onToast(`Custom marksheet design & copy saved for "${currentExam.title}".`);
  };

  const handleApplyToAllExams = () => {
    const cleanTpl = buildCleanTemplatePayload();
    const syncedLegacyBgUrl = template.watermarkLogoUrl || bgUrl || '';
    const syncedLegacyBgPid = template.watermarkLogoPublicId || bgPublicId || '';
    for (const ex of allExams) {
      onUpdateExam(ex.id, {
        stationeryMode,
        marksheetBgUrl: syncedLegacyBgUrl,
        marksheetBgPublicId: syncedLegacyBgPid,
        signatories,
        marksheetTemplate: cleanTpl,
      });
    }
    onToast(`Applied marksheet template & signatories across ${allExams.length} examination(s).`);
  };

  const handleSaveStudentMeta = () => {
    onUpdateExam(currentExam.id, {
      studentMarksheetMeta: metaMap,
    });
    onToast(
      `Saved student transcript metadata & custom values for ${activeStudent?.fullName || 'student'}.`
    );
  };

  const handleSyncAttendanceToMarksheet = async () => {
    if (!autoFillAttChecked) return;
    setAttSyncBusy(true);
    try {
      const res = await fetch('/api/attendance/marksheet-sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({
          examId: currentExam.id,
          fromDate: attFromDate,
          toDate: attToDate,
          apply: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not sync attendance.');
        return;
      }
      if (data.computedMeta && typeof data.computedMeta === 'object') {
        const nextMeta: Record<string, StudentMarksheetMeta> = { ...metaMap };
        for (const [stuId, vals] of Object.entries(
          data.computedMeta as Record<string, { workingDays: number; daysPresent: number }>
        )) {
          nextMeta[stuId] = {
            ...(nextMeta[stuId] || {}),
            workingDays: vals.workingDays,
            daysPresent: vals.daysPresent,
            autoFillAttendance: true,
            attendanceFromDate: attFromDate,
            attendanceToDate: attToDate,
          };
        }
        setMetaMap(nextMeta);
        onUpdateExam(currentExam.id, { studentMarksheetMeta: nextMeta });
      }
      onToast(
        data.updatedCount > 0
          ? `Auto-filled attendance for ${data.updatedCount} student(s) (${attFromDate} to ${attToDate}).`
          : 'No recorded attendance found in that date range.'
      );
    } catch {
      onToast('Network error while syncing attendance.');
    } finally {
      setAttSyncBusy(false);
    }
  };

  // Bio Matrix Helpers
  const handleAddBioRow = () => {
    const newRow: BioTableRowSchema = {
      id: createUid('bio-row'),
      cells: [
        {
          id: createUid('bc'),
          label: 'Field Label',
          valueTemplate: '{{studentName}}',
          colSpan: 1,
        },
        {
          id: createUid('bc'),
          label: 'Second Field',
          valueTemplate: '{{rollNumber}}',
          colSpan: 1,
        },
      ],
    };
    setTemplate((prev) => ({
      ...prev,
      useCustomBioMatrix: true,
      bioMatrixRows: [...prev.bioMatrixRows, newRow],
    }));
  };

  const handleMoveBioRow = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= template.bioMatrixRows.length) return;
    setTemplate((prev) => {
      const next = [...prev.bioMatrixRows];
      const [moved] = next.splice(idx, 1);
      next.splice(nextIdx, 0, moved);
      return { ...prev, bioMatrixRows: next };
    });
  };

  const handleDeleteBioRow = (rowId: string) => {
    setTemplate((prev) => ({
      ...prev,
      bioMatrixRows: prev.bioMatrixRows.filter((r) => r.id !== rowId),
    }));
  };

  const handleAddBioCell = (rowId: string) => {
    setTemplate((prev) => ({
      ...prev,
      bioMatrixRows: prev.bioMatrixRows.map((r) =>
        r.id === rowId
          ? {
              ...r,
              cells: [
                ...r.cells,
                {
                  id: createUid('bc'),
                  label: 'New Field',
                  valueTemplate: '',
                  colSpan: 1,
                },
              ],
            }
          : r
      ),
    }));
  };

  const handleUpdateBioCell = (
    rowId: string,
    cellId: string,
    patch: Partial<BioTableCellSchema>
  ) => {
    setTemplate((prev) => ({
      ...prev,
      bioMatrixRows: prev.bioMatrixRows.map((r) =>
        r.id === rowId
          ? {
              ...r,
              cells: r.cells.map((c) => (c.id === cellId ? { ...c, ...patch } : c)),
            }
          : r
      ),
    }));
  };

  const handleDeleteBioCell = (rowId: string, cellId: string) => {
    setTemplate((prev) => ({
      ...prev,
      bioMatrixRows: prev.bioMatrixRows.map((r) =>
        r.id === rowId
          ? {
              ...r,
              cells: r.cells.filter((c) => c.id !== cellId),
            }
          : r
      ),
    }));
  };

  const insertTokenIntoBioCell = (token: string) => {
    if (!activeBioTokenCellId) return;
    setTemplate((prev) => ({
      ...prev,
      bioMatrixRows: prev.bioMatrixRows.map((r) => ({
        ...r,
        cells: r.cells.map((c) =>
          c.id === activeBioTokenCellId
            ? {
                ...c,
                valueTemplate: c.valueTemplate
                  ? `${c.valueTemplate} ${token}`
                  : token,
              }
            : c
        ),
      })),
    }));
  };

  // Grouped Header Helpers
  const handleAddHeaderGroup = () => {
    const newGrp: MarksTableGroupHeaderSchema = {
      id: createUid('grp'),
      label: 'Marks Obtained',
      columnKeys: ['cq', 'mcq', 'prac'],
      bgColor: '#e2e8f0',
    };
    setTemplate((prev) => ({
      ...prev,
      marksHeaderGroups: [...prev.marksHeaderGroups, newGrp],
    }));
  };

  const handleUpdateHeaderGroup = (
    grpId: string,
    patch: Partial<MarksTableGroupHeaderSchema>
  ) => {
    setTemplate((prev) => ({
      ...prev,
      marksHeaderGroups: prev.marksHeaderGroups.map((g) =>
        g.id === grpId ? { ...g, ...patch } : g
      ),
    }));
  };

  const handleToggleColumnInGroup = (grpId: string, colKey: MarksheetTableColumnKey) => {
    setTemplate((prev) => ({
      ...prev,
      marksHeaderGroups: prev.marksHeaderGroups.map((g) => {
        if (g.id !== grpId) {
          // Ensure a column key belongs to at most one group
          return {
            ...g,
            columnKeys: g.columnKeys.filter((k) => k !== colKey),
          };
        }
        const has = g.columnKeys.includes(colKey);
        return {
          ...g,
          columnKeys: has
            ? g.columnKeys.filter((k) => k !== colKey)
            : [...g.columnKeys, colKey],
        };
      }),
    }));
  };

  const handleDeleteHeaderGroup = (grpId: string) => {
    setTemplate((prev) => ({
      ...prev,
      marksHeaderGroups: prev.marksHeaderGroups.filter((g) => g.id !== grpId),
    }));
  };

  // Custom Field & Block handlers
  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newFieldLabel.trim();
    if (!label) return;
    const field: MarksheetCustomField = {
      id: `cf-${Date.now().toString(36)}`,
      label,
      scope: newFieldScope,
      placement: newFieldPlacement,
      defaultValue: newFieldDefault.trim() || undefined,
    };
    setTemplate((prev) => ({
      ...prev,
      customFields: [...prev.customFields, field],
    }));
    setNewFieldLabel('');
    setNewFieldDefault('');
  };

  const handleRemoveCustomField = (id: string) => {
    setTemplate((prev) => ({
      ...prev,
      customFields: prev.customFields.filter((f) => f.id !== id),
    }));
  };

  const handleAddCustomTextBlock = (e: React.FormEvent) => {
    e.preventDefault();
    const content = newBlockContent.trim();
    if (!content) return;
    const block: MarksheetCustomTextBlock = {
      id: `blk-${Date.now().toString(36)}`,
      title: newBlockTitle.trim() || undefined,
      content,
      placement: newBlockPlacement,
      align: newBlockAlign,
      fontSizePx: 11,
      bordered: newBlockBordered,
    };
    setTemplate((prev) => ({
      ...prev,
      customTextBlocks: [...prev.customTextBlocks, block],
    }));
    setNewBlockTitle('');
    setNewBlockContent('');
  };

  const handleUpdateCustomBlock = (blockId: string, content: string) => {
    setTemplate((prev) => ({
      ...prev,
      customTextBlocks: prev.customTextBlocks.map((b) =>
        b.id === blockId ? { ...b, content } : b
      ),
    }));
  };

  const handleUpdateCustomBlockStyle = (
    blockId: string,
    patch: Partial<MarksheetCustomTextBlock>
  ) => {
    setTemplate((prev) => ({
      ...prev,
      customTextBlocks: prev.customTextBlocks.map((b) =>
        b.id === blockId ? { ...b, ...patch } : b
      ),
    }));
  };

  const handleRemoveCustomBlock = (blockId: string) => {
    setTemplate((prev) => ({
      ...prev,
      customTextBlocks: prev.customTextBlocks.filter((b) => b.id !== blockId),
    }));
  };

  const handleDownloadStudioPdf = async () => {
    if (!studioSheetRef.current || !activeResult) return;
    setIsDownloadingPdf(true);
    try {
      await downloadMarksheetAsPdf(
        studioSheetRef.current,
        `Marksheet-${activeResult.studentName}-Roll-${activeResult.rollNumber}`,
        template.orientation
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrintStudio = () => {
    if (!activeResult) return;
    printMarksheetDocument(
      `Marksheet-${activeResult.studentName}-Roll-${activeResult.rollNumber}`
    );
  };

  const perStudentCustomFields = template.customFields.filter((f) => f.scope === 'per-student');
  const hiddenBoxKeys = Object.entries(template.labelStyles || {})
    .filter(([, style]) => style?.hidden)
    .map(([key]) => key);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start marksheet-print-host">
      {/* LEFT CONTROLS: MARKSHEET STUDIO PRO */}
      <div className="xl:col-span-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-4 no-print">
        <div className="border-b border-outline-variant/20 pb-3 flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-primary-container text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Marksheet Layout &amp; Table Studio</span>
            </div>
            <h2 className="text-base font-bold text-on-surface mt-0.5">
              Design Presets, Bio Matrix &amp; Custom Tables
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Build official Bangladeshi Board transcripts, reorder marks columns, merge custom table cells, or save reusable named presets.
            </p>
          </div>
          {template.activeCustomPresetName && (
            <span className="px-2.5 py-1 rounded-lg bg-primary-fixed/30 border border-primary-container/30 text-[10px] font-bold text-primary-container shrink-0 whitespace-nowrap">
              {template.activeCustomPresetName}
            </span>
          )}
        </div>

        {/* Studio Section Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1.5 rounded-xl bg-surface-container-low border border-outline-variant/25 text-[11px]">
          {(
            [
              { id: 'design', label: 'Design', icon: Palette },
              { id: 'bio-grid', label: 'Bio Matrix', icon: TableProperties },
              { id: 'columns', label: 'Marks Table', icon: Columns3 },
              { id: 'custom-fields', label: 'N×M Tables', icon: Grid2x2Plus },
              { id: 'labels', label: 'Copy & Text', icon: Type },
              { id: 'signatories', label: 'Signers', icon: FileText },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudioSection(tab.id)}
                className={`py-2 px-2 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  studioSection === tab.id
                    ? 'bg-primary-container text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* SECTION 1: DESIGN, NAMED PRESETS, BD TRANSCRIPT & LAYERS */}
        {studioSection === 'design' && (
          <div className="space-y-4 text-xs max-h-[640px] overflow-y-auto pr-1">
            {/* Reusable Named Preset Library */}
            <div className="p-3.5 rounded-xl bg-surface-container-low/80 border border-primary-container/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-on-surface flex items-center gap-1.5">
                  <BookmarkCheck className="w-4 h-4 text-primary-container" />
                  <span>Saved Reusable Presets ({savedPresets.length})</span>
                </span>
                <span className="text-[10px] text-on-surface-variant font-mono">
                  Reusable across exams
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Preset Name (e.g. SSC Science Sheet)"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                />
                <button
                  type="button"
                  onClick={handleSaveAsNamedPreset}
                  className="px-2.5 py-1.5 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Preset</span>
                </button>
              </div>
              <input
                type="text"
                value={presetDescInput}
                onChange={(e) => setPresetDescInput(e.target.value)}
                placeholder="Optional note (e.g. Double border + 4th subject bonus enabled)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-[11px]"
              />

              {savedPresets.length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                  {savedPresets.map((preset) => {
                    const isActive = template.activeCustomPresetId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                          isActive
                            ? 'bg-primary-fixed/20 border-primary-container'
                            : 'bg-white border-outline-variant/30'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-on-surface truncate text-[11px]">
                            {preset.name}
                          </div>
                          <div className="text-[10px] text-on-surface-variant font-mono truncate">
                            {preset.template.layoutPreset || 'custom'} &bull;{' '}
                            {preset.template.orientation || 'portrait'}
                            {preset.description ? ` · ${preset.description}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLoadNamedPreset(preset)}
                            className="px-2 py-1 rounded bg-primary-container text-on-primary font-bold text-[10px] cursor-pointer whitespace-nowrap"
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateNamedPreset(preset)}
                            className="p-1 rounded bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 cursor-pointer"
                            title="Duplicate Preset"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNamedPreset(preset.id)}
                            className="p-1 rounded text-error hover:bg-error-container/20 cursor-pointer"
                            title="Delete Preset"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Orientation Switcher */}
            <div className="space-y-1.5">
              <label className="block font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                A4 Page Orientation
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({ ...prev, orientation: 'portrait' }))
                  }
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors flex items-center gap-2.5 ${
                    template.orientation === 'portrait'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container'
                      : 'border-outline-variant/30 bg-surface-container-low text-on-surface'
                  }`}
                >
                  <RectangleVertical className="w-4 h-4 shrink-0" />
                  <div>
                    <div className="font-bold">Portrait A4</div>
                    <div className="text-[10px] opacity-80">210 × 297 mm Classic</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({
                      ...prev,
                      orientation: 'landscape',
                      density: 'compact',
                    }))
                  }
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors flex items-center gap-2.5 ${
                    template.orientation === 'landscape'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container'
                      : 'border-outline-variant/30 bg-surface-container-low text-on-surface'
                  }`}
                >
                  <RectangleHorizontal className="w-4 h-4 shrink-0" />
                  <div>
                    <div className="font-bold">Landscape A4</div>
                    <div className="text-[10px] opacity-80">297 × 210 mm 2-Column</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Built-In Layout Presets (3 Core Modes Only) */}
            <div className="space-y-1.5">
              <label className="block font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Built-In Academic &amp; Board Presets
              </label>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset('bd-academic-transcript')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                    template.layoutPreset === 'bd-academic-transcript'
                      ? 'border-primary-container bg-primary-fixed/30 text-primary-container'
                      : 'border-outline-variant/40 bg-surface-container-low text-on-surface hover:border-primary-container/50'
                  }`}
                >
                  <div>
                    <div className="font-bold text-xs">
                      BD Board Academic Transcript (SSC / Secondary Format)
                    </div>
                    <div className="text-[10px] opacity-80">
                      Double navy border, 3-zone scale &amp; crest, colon bio, 12-col table with core GPA &amp; GP above 2
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-primary-container text-on-primary text-[10px] font-bold shrink-0 whitespace-nowrap">
                    Official Board
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => applyPreset('nctb-classic')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                    template.layoutPreset === 'nctb-classic'
                      ? 'border-primary-container bg-primary-fixed/30 text-primary-container'
                      : 'border-outline-variant/40 bg-surface-container-low text-on-surface hover:border-primary-container/50'
                  }`}
                >
                  <div>
                    <div className="font-bold text-xs">NCTB Classic</div>
                    <div className="text-[10px] opacity-80">
                      Centered serif letterhead, side-by-side bio &amp; grading scale, classic double frame
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface text-[10px] font-bold shrink-0 whitespace-nowrap">
                    Classic
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => applyPreset('custom-builder')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                    template.layoutPreset === 'custom-builder'
                      ? 'border-secondary bg-secondary-fixed/30 text-secondary'
                      : 'border-outline-variant/40 bg-surface-container-low text-on-surface hover:border-secondary/50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <TableProperties className="w-4 h-4 shrink-0" />
                    <div>
                      <div className="font-bold text-xs">Custom Table &amp; Layout Builder Mode</div>
                      <div className="text-[10px] opacity-80">
                        Custom bio matrix, grouped subject columns, merged table blocks &amp; full section ordering
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-secondary/15 text-secondary text-[10px] font-bold shrink-0 whitespace-nowrap">
                    Builder
                  </span>
                </button>
              </div>
            </div>

            {/* BD Board Academic Transcript Complete Controls */}
            {template.layoutPreset === 'bd-academic-transcript' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      BD Board Transcript Complete Controls
                    </div>
                    <div className="text-[10px] text-slate-600">
                      Click any text on the preview to edit inline, or adjust box &amp; column sizes below.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={resetBdBoardDefaults}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-bold text-slate-800 hover:border-primary-container inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset SSC</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                      Upazila Name
                    </label>
                    <input
                      type="text"
                      value={template.boardUpazila}
                      onChange={(e) => updateTemplateField({ boardUpazila: e.target.value })}
                      placeholder="e.g. Savar"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                      District Name
                    </label>
                    <input
                      type="text"
                      value={template.boardDistrict}
                      onChange={(e) => updateTemplateField({ boardDistrict: e.target.value })}
                      placeholder="e.g. Dhaka"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                      School Code
                    </label>
                    <input
                      type="text"
                      value={template.boardSchoolCode}
                      onChange={(e) => updateTemplateField({ boardSchoolCode: e.target.value })}
                      placeholder="e.g. 1204"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                      Serial Prefix
                    </label>
                    <input
                      type="text"
                      value={template.serialPrefix}
                      onChange={(e) => updateTemplateField({ serialPrefix: e.target.value })}
                      placeholder="SCH"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                      Publication Date Override
                    </label>
                    <input
                      type="text"
                      value={template.publicationDate}
                      onChange={(e) => updateTemplateField({ publicationDate: e.target.value })}
                      placeholder="e.g. 15 December, 2026"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                      Default Student Type
                    </label>
                    <input
                      type="text"
                      value={template.labels.defaultStudentType}
                      onChange={(e) => updateLabel('defaultStudentType', e.target.value)}
                      placeholder="Regular"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-2 p-2 rounded-lg bg-white border border-outline-variant/30 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={template.showWorkingDaysBox}
                      onChange={(e) =>
                        setTemplate((prev) => ({
                          ...prev,
                          showWorkingDaysBox: e.target.checked,
                        }))
                      }
                    />
                    <span>Show Working Days Box</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 rounded-lg bg-white border border-outline-variant/30 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={template.showDaysPresentBox}
                      onChange={(e) =>
                        setTemplate((prev) => ({
                          ...prev,
                          showDaysPresentBox: e.target.checked,
                        }))
                      }
                    />
                    <span>Show Days Present Box</span>
                  </label>
                </div>

                {/* Box Sizes & Spacing Controls */}
                <details className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-2" open>
                  <summary className="font-bold text-[11px] text-slate-900 cursor-pointer select-none">
                    Box Sizes, Fonts &amp; Spacing Controls
                  </summary>
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Inner Frame Pad</span>
                        <span className="font-mono">{template.bdBoardGeometry.innerPaddingPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={28}
                        step={1}
                        value={template.bdBoardGeometry.innerPaddingPx}
                        onChange={(e) =>
                          updateBdGeometry({ innerPaddingPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Crest Logo Height</span>
                        <span className="font-mono">{template.bdBoardGeometry.crestHeightPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={28}
                        max={96}
                        step={2}
                        value={template.bdBoardGeometry.crestHeightPx}
                        onChange={(e) =>
                          updateBdGeometry({ crestHeightPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Title Badge Font</span>
                        <span className="font-mono">{template.bdBoardGeometry.badgeFontSizePx}px</span>
                      </div>
                      <input
                        type="range"
                        min={9}
                        max={18}
                        step={1}
                        value={template.bdBoardGeometry.badgeFontSizePx}
                        onChange={(e) =>
                          updateBdGeometry({ badgeFontSizePx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Badge Pad (X / Y)</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.badgePaddingX}/{template.bdBoardGeometry.badgePaddingY}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="range"
                          min={6}
                          max={32}
                          step={2}
                          value={template.bdBoardGeometry.badgePaddingX}
                          onChange={(e) =>
                            updateBdGeometry({ badgePaddingX: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Horizontal Padding"
                        />
                        <input
                          type="range"
                          min={2}
                          max={12}
                          step={1}
                          value={template.bdBoardGeometry.badgePaddingY}
                          onChange={(e) =>
                            updateBdGeometry({ badgePaddingY: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Vertical Padding"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Scale Box Width</span>
                        <span className="font-mono">{template.bdBoardGeometry.gradingScaleWidthPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={160}
                        max={300}
                        step={5}
                        value={template.bdBoardGeometry.gradingScaleWidthPx}
                        onChange={(e) =>
                          updateBdGeometry({ gradingScaleWidthPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Scale Font / Pad</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.gradingScaleFontSizePx}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="range"
                          min={7}
                          max={11}
                          step={0.5}
                          value={template.bdBoardGeometry.gradingScaleFontSizePx}
                          onChange={(e) =>
                            updateBdGeometry({ gradingScaleFontSizePx: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Scale Font Size"
                        />
                        <input
                          type="range"
                          min={1}
                          max={6}
                          step={0.5}
                          value={template.bdBoardGeometry.gradingScaleCellPadY}
                          onChange={(e) =>
                            updateBdGeometry({ gradingScaleCellPadY: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Scale Row Padding"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Bio Split (L:R)</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.bioLeftColSpan}:{12 - template.bdBoardGeometry.bioLeftColSpan}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={8}
                        step={1}
                        value={template.bdBoardGeometry.bioLeftColSpan}
                        onChange={(e) =>
                          updateBdGeometry({ bioLeftColSpan: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Bio Font / Row Gap</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.bioFontSizePx}px / {template.bdBoardGeometry.bioRowGapPx}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="range"
                          min={9}
                          max={14}
                          step={0.5}
                          value={template.bdBoardGeometry.bioFontSizePx}
                          onChange={(e) =>
                            updateBdGeometry({ bioFontSizePx: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Bio Font Size"
                        />
                        <input
                          type="range"
                          min={0}
                          max={8}
                          step={1}
                          value={template.bdBoardGeometry.bioRowGapPx}
                          onChange={(e) =>
                            updateBdGeometry({ bioRowGapPx: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Bio Row Gap"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Bio Label W (Left)</span>
                        <span className="font-mono">{template.bdBoardGeometry.bioLeftLabelWidthPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={85}
                        max={175}
                        step={5}
                        value={template.bdBoardGeometry.bioLeftLabelWidthPx}
                        onChange={(e) =>
                          updateBdGeometry({ bioLeftLabelWidthPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Bio Label W (Right)</span>
                        <span className="font-mono">{template.bdBoardGeometry.bioRightLabelWidthPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={75}
                        max={160}
                        step={5}
                        value={template.bdBoardGeometry.bioRightLabelWidthPx}
                        onChange={(e) =>
                          updateBdGeometry({ bioRightLabelWidthPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Table Font Size</span>
                        <span className="font-mono">{template.bdBoardGeometry.tableFontSizePx}px</span>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={13}
                        step={0.5}
                        value={template.bdBoardGeometry.tableFontSizePx}
                        onChange={(e) =>
                          updateBdGeometry({ tableFontSizePx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Table Cell Pad (Y / X)</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.tableCellPadY}/{template.bdBoardGeometry.tableCellPadX}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="range"
                          min={2}
                          max={10}
                          step={1}
                          value={template.bdBoardGeometry.tableCellPadY}
                          onChange={(e) =>
                            updateBdGeometry({ tableCellPadY: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Cell Vertical Padding"
                        />
                        <input
                          type="range"
                          min={2}
                          max={10}
                          step={1}
                          value={template.bdBoardGeometry.tableCellPadX}
                          onChange={(e) =>
                            updateBdGeometry({ tableCellPadX: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Cell Horizontal Padding"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Summary Strip Font / Pad</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.summaryFontSizePx}px / {template.bdBoardGeometry.summaryPadY}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="range"
                          min={8.5}
                          max={14}
                          step={0.5}
                          value={template.bdBoardGeometry.summaryFontSizePx}
                          onChange={(e) =>
                            updateBdGeometry({ summaryFontSizePx: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                        />
                        <input
                          type="range"
                          min={3}
                          max={14}
                          step={1}
                          value={template.bdBoardGeometry.summaryPadY}
                          onChange={(e) =>
                            updateBdGeometry({ summaryPadY: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Signature Gap / Height</span>
                        <span className="font-mono">
                          {template.bdBoardGeometry.signatureTopGapPx}px / {template.bdBoardGeometry.signatureLineHeightPx}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="range"
                          min={12}
                          max={64}
                          step={2}
                          value={template.bdBoardGeometry.signatureTopGapPx}
                          onChange={(e) =>
                            updateBdGeometry({ signatureTopGapPx: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Space Above Signatures"
                        />
                        <input
                          type="range"
                          min={24}
                          max={72}
                          step={2}
                          value={template.bdBoardGeometry.signatureLineHeightPx}
                          onChange={(e) =>
                            updateBdGeometry({ signatureLineHeightPx: Number(e.target.value) })
                          }
                          className="w-full accent-primary-container cursor-pointer"
                          title="Signature Box Height"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Signature Line Width</span>
                        <span className="font-mono">{template.bdBoardGeometry.signatureLineWidthPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={80}
                        max={200}
                        step={5}
                        value={template.bdBoardGeometry.signatureLineWidthPx}
                        onChange={(e) =>
                          updateBdGeometry({ signatureLineWidthPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
                        <span>Remarks Top Gap</span>
                        <span className="font-mono">{template.bdBoardGeometry.remarksTopGapPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={24}
                        step={1}
                        value={template.bdBoardGeometry.remarksTopGapPx}
                        onChange={(e) =>
                          updateBdGeometry({ remarksTopGapPx: Number(e.target.value) })
                        }
                        className="w-full accent-primary-container cursor-pointer"
                      />
                    </div>
                  </div>
                </details>

                {/* Marks Table Column Widths (px) */}
                <details className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-2">
                  <summary className="font-bold text-[11px] text-slate-900 cursor-pointer select-none">
                    Marks Table Column Widths (px, 0 = Auto)
                  </summary>
                  <div className="grid grid-cols-3 gap-2 pt-2">
                    {(
                      [
                        ['sl', 'SL. No.'],
                        ['code', 'Sub. Code'],
                        ['subject', 'Subject'],
                        ['full', 'Full'],
                        ['pass', 'Pass'],
                        ['ct', 'CT'],
                        ['cq', 'CQ'],
                        ['mcq', 'MCQ'],
                        ['prac', 'Prac.'],
                        ['total', 'Total'],
                        ['highest', 'Highest'],
                        ['grade', 'Grade'],
                        ['gp', 'GP'],
                        ['gpaWithoutFourth', 'GPA w/o 4th'],
                        ['overallGpa', 'Final GPA'],
                      ] as const
                    ).map(([colKey, colLabel]) => (
                      <div key={colKey}>
                        <label className="block text-[9.5px] font-semibold text-slate-600 mb-0.5">
                          {colLabel}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={240}
                          value={template.bdBoardGeometry.columnWidths[colKey]}
                          onChange={(e) =>
                            updateBdColumnWidth(
                              colKey,
                              Math.max(0, Math.min(240, Number(e.target.value) || 0))
                            )
                          }
                          className="w-full px-2 py-1 rounded border border-slate-300 font-mono text-[11px]"
                        />
                      </div>
                    ))}
                  </div>
                </details>

                {/* BD Board Editable Text Labels */}
                <details className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-2">
                  <summary className="font-bold text-[11px] text-slate-900 cursor-pointer select-none">
                    Edit All BD Board Text Labels (Bio, Scale, Summary &amp; Footer)
                  </summary>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    {(
                      [
                        ['serialPrefixLabel', 'Serial Label'],
                        ['studentIdPrefixLabel', 'Student ID Label'],
                        ['scaleLetterGradeLabel', 'Scale Col 1'],
                        ['scaleIntervalLabel', 'Scale Col 2'],
                        ['scaleGradePointLabel', 'Scale Col 3'],
                        ['bdNameLabel', 'Name Label'],
                        ['bdFatherLabel', 'Father Label'],
                        ['bdMotherLabel', 'Mother Label'],
                        ['bdDobLabel', 'DOB Label'],
                        ['bdRegLabel', 'Reg No. Label'],
                        ['bdStudentTypeLabel', 'Type Label'],
                        ['bdClassLabel', 'Class Label'],
                        ['bdSectionLabel', 'Section Label'],
                        ['bdGroupLabel', 'Group Label'],
                        ['bdRollLabel', 'Roll Label'],
                        ['bdSessionLabel', 'Session Label'],
                        ['bdMeritLabel', 'Merit Label'],
                        ['bdTotalMarksLabel', 'Summary Marks'],
                        ['bdWorkingDaysLabel', 'Summary Working Days'],
                        ['bdDaysPresentLabel', 'Summary Days Present'],
                        ['bdResultStatusLabel', 'Summary Result'],
                        ['bdPassedValueText', 'Passed Value'],
                        ['bdFailedValueText', 'Failed Value'],
                        ['bdRemarksLabel', 'Remarks Label'],
                        ['bdPublishDateLabel', 'Publish Date Label'],
                        ['bdHeadSealSuffix', 'Head Seal Suffix'],
                      ] as const
                    ).map(([labelKey, caption]) => (
                      <div key={labelKey}>
                        <label className="block text-[9.5px] font-semibold text-slate-600 mb-0.5">
                          {caption}
                        </label>
                        <input
                          type="text"
                          value={template.labels[labelKey] || ''}
                          onChange={(e) => updateLabel(labelKey, e.target.value)}
                          className="w-full px-2 py-1 rounded border border-slate-300 text-[11px]"
                        />
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            )}

            {/* Candidate Info Block Style */}
            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">
                Candidate Info Block Style
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({ ...prev, bioLayoutStyle: 'board-colon' }))
                  }
                  className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                    template.bioLayoutStyle === 'board-colon'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container font-bold'
                      : 'border-outline-variant/30 bg-surface-container-low text-on-surface'
                  }`}
                >
                  <div className="font-bold">Board Colon</div>
                  <div className="text-[10px] opacity-80">Name : [Value]</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({ ...prev, bioLayoutStyle: 'table-formal' }))
                  }
                  className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                    template.bioLayoutStyle === 'table-formal'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container font-bold'
                      : 'border-outline-variant/30 bg-surface-container-low text-on-surface'
                  }`}
                >
                  <div className="font-bold">Formal Table</div>
                  <div className="text-[10px] opacity-80">Ruled grid cells</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({ ...prev, bioLayoutStyle: 'grid-compact' }))
                  }
                  className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                    template.bioLayoutStyle === 'grid-compact'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container font-bold'
                      : 'border-outline-variant/30 bg-surface-container-low text-on-surface'
                  }`}
                >
                  <div className="font-bold">Compact Card</div>
                  <div className="text-[10px] opacity-80">Rounded cards</div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStationeryMode('full-design')}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                  stationeryMode === 'full-design'
                    ? 'border-primary-container bg-primary-fixed/25'
                    : 'border-outline-variant/30 bg-surface-container-low'
                }`}
              >
                <div className="font-bold text-on-surface">Full Digital Design</div>
                <div className="text-[10px] text-on-surface-variant mt-0.5">
                  Renders header, frame &amp; crest on plain A4
                </div>
              </button>
              <button
                type="button"
                onClick={() => setStationeryMode('pre-printed-overlay')}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                  stationeryMode === 'pre-printed-overlay'
                    ? 'border-secondary bg-secondary-fixed/25'
                    : 'border-outline-variant/30 bg-surface-container-low'
                }`}
              >
                <div className="font-bold text-on-surface">Pre-Printed Pad</div>
                <div className="text-[10px] text-on-surface-variant mt-0.5">
                  Hides header &amp; border for letterhead paper
                </div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Header Layout
                </label>
                <select
                  value={template.headerLayout}
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      headerLayout: e.target.value as ResolvedMarksheetTemplate['headerLayout'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  <option value="centered">Centered Crest</option>
                  <option value="left-crest">Left-Logo Letterhead</option>
                  <option value="split-banner">Split Color Banner</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Spacing Density
                </label>
                <select
                  value={template.density}
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      density: e.target.value as ResolvedMarksheetTemplate['density'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  <option value="compact">Compact (12+ Subjects)</option>
                  <option value="balanced">Balanced Standard</option>
                  <option value="spacious">Spacious Formal</option>
                </select>
              </div>
            </div>

            {/* Dual Font Pairing */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Heading / Display Font
                </label>
                <select
                  value={template.headingFont}
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      headingFont: e.target.value as MarksheetFontId,
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  {MARKSHEET_FONT_OPTIONS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Body &amp; Table Font
                </label>
                <select
                  value={template.bodyFont}
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      bodyFont: e.target.value as MarksheetFontId,
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  {MARKSHEET_FONT_OPTIONS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">
                Decorative Border Frame
              </label>
              <select
                value={template.borderStyle}
                onChange={(e) =>
                  setTemplate((prev) => ({
                    ...prev,
                    borderStyle: e.target.value as ResolvedMarksheetTemplate['borderStyle'],
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
              >
                <option value="classic-double">Classic Double Border</option>
                <option value="modern-clean">Modern Clean Rounded</option>
                <option value="official-seal">Official Certificate Box</option>
                <option value="ornate-guilloche">Ornate Guilloché Crest Frame</option>
                <option value="diploma-crest">Royal Diploma Pinstripe</option>
                <option value="corner-brackets">Architectural Corner Brackets</option>
                <option value="none">Borderless / Minimal</option>
              </select>
            </div>

            {/* Sliders for Geometry */}
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/25">
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                  <span>Page Margin</span>
                  <span className="font-mono">{template.pageMarginMm} mm</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={18}
                  step={1}
                  value={template.pageMarginMm}
                  onChange={(e) =>
                    setTemplate((prev) => ({ ...prev, pageMarginMm: Number(e.target.value) }))
                  }
                  className="w-full accent-primary-container cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                  <span>Text Scale</span>
                  <span className="font-mono">{Math.round(template.fontScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.15}
                  step={0.05}
                  value={template.fontScale}
                  onChange={(e) =>
                    setTemplate((prev) => ({ ...prev, fontScale: Number(e.target.value) }))
                  }
                  className="w-full accent-primary-container cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                  <span>Border Width</span>
                  <span className="font-mono">{template.borderWidthPx} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={template.borderWidthPx}
                  onChange={(e) =>
                    setTemplate((prev) => ({ ...prev, borderWidthPx: Number(e.target.value) }))
                  }
                  className="w-full accent-primary-container cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                  <span>Corner Radius</span>
                  <span className="font-mono">{template.borderRadiusPx} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={2}
                  value={template.borderRadiusPx}
                  onChange={(e) =>
                    setTemplate((prev) => ({ ...prev, borderRadiusPx: Number(e.target.value) }))
                  }
                  className="w-full accent-primary-container cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-on-surface-variant mb-1.5">
                Accent Seal Color
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setTemplate((prev) => ({ ...prev, accentColor: preset.hex }))}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      template.accentColor.toLowerCase() === preset.hex.toLowerCase()
                        ? 'border-on-surface bg-surface-container'
                        : 'border-outline-variant/30 bg-white'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full inline-block"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
                <input
                  type="color"
                  value={template.accentColor}
                  onChange={(e) =>
                    setTemplate((prev) => ({ ...prev, accentColor: e.target.value }))
                  }
                  className="w-8 h-8 rounded-lg border border-outline-variant/40 cursor-pointer"
                  title="Pick custom color"
                />
              </div>
            </div>

            {/* Layer 1: Full-Page Sheet Background */}
            <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 space-y-2.5">
              <MediaUploadInput
                label="Full-Page Sheet Background (Edge-to-Edge)"
                value={template.pageBackgroundUrl}
                onChange={(url) =>
                  setTemplate((prev) => ({ ...prev, pageBackgroundUrl: url }))
                }
                onChangeMedia={({ url, publicId }) =>
                  setTemplate((prev) => ({
                    ...prev,
                    pageBackgroundUrl: url,
                    pageBackgroundPublicId:
                      publicId !== undefined ? publicId : prev.pageBackgroundPublicId,
                  }))
                }
                folder="erp/exams"
                previewShape="wide"
                buttonLabel="Upload Background"
                helperText="Full A4 stationery texture, border frame image, or parchment backdrop."
              />
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                  <span>Background Opacity</span>
                  <span className="font-mono">
                    {Math.round(template.pageBackgroundOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={template.pageBackgroundOpacity}
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      pageBackgroundOpacity: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-primary-container cursor-pointer"
                />
              </div>
            </div>

            {/* Layer 2: Independent Centered Watermark Crest Logo */}
            <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-on-surface flex items-center gap-1.5">
                  <Stamp className="w-3.5 h-3.5 text-primary-container" />
                  <span>Centered Watermark Crest Logo</span>
                </span>
                {cmsConfig.crestUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setTemplate((prev) => ({
                        ...prev,
                        watermarkLogoUrl: cmsConfig.crestUrl || '',
                        watermarkLogoPublicId: '',
                      }));
                      setBgUrl(cmsConfig.crestUrl || '');
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-outline-variant/40 text-[10px] font-bold text-primary-container hover:bg-primary-fixed/25 cursor-pointer"
                  >
                    Copy School Crest
                  </button>
                )}
              </div>
              <MediaUploadInput
                label="Watermark Logo Image"
                value={template.watermarkLogoUrl}
                onChange={(url) => {
                  setTemplate((prev) => ({ ...prev, watermarkLogoUrl: url }));
                  setBgUrl(url);
                }}
                onChangeMedia={({ url, publicId }) => {
                  setTemplate((prev) => ({
                    ...prev,
                    watermarkLogoUrl: url,
                    watermarkLogoPublicId:
                      publicId !== undefined ? publicId : prev.watermarkLogoPublicId,
                  }));
                  setBgUrl(url);
                  if (publicId !== undefined) setBgPublicId(publicId);
                }}
                folder="erp/exams"
                previewShape="square"
                buttonLabel="Upload Watermark"
                helperText="Centered transparent crest emblem rendered behind transcript marks."
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                    <span>Logo Scale</span>
                    <span className="font-mono">{template.watermarkScalePercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={120}
                    step={5}
                    value={template.watermarkScalePercent}
                    onChange={(e) =>
                      setTemplate((prev) => ({
                        ...prev,
                        watermarkScalePercent: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-primary-container cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-on-surface-variant mb-1">
                    <span>Watermark Opacity</span>
                    <span className="font-mono">{Math.round(template.watermarkOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.04}
                    max={0.35}
                    step={0.01}
                    value={template.watermarkOpacity}
                    onChange={(e) =>
                      setTemplate((prev) => ({
                        ...prev,
                        watermarkOpacity: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-primary-container cursor-pointer"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                  Watermark Layer Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTemplate((prev) => ({ ...prev, watermarkBlendMode: 'behind' }))
                    }
                    className={`p-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      template.watermarkBlendMode === 'behind'
                        ? 'border-primary-container bg-primary-fixed/25 text-primary-container'
                        : 'border-outline-variant/30 bg-white text-on-surface-variant'
                    }`}
                  >
                    Behind Content
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTemplate((prev) => ({
                        ...prev,
                        watermarkBlendMode: 'multiply-overlay',
                      }))
                    }
                    className={`p-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      template.watermarkBlendMode === 'multiply-overlay'
                        ? 'border-primary-container bg-primary-fixed/25 text-primary-container'
                        : 'border-outline-variant/30 bg-white text-on-surface-variant'
                    }`}
                  >
                    Ink Overlay (Multiply)
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: CUSTOM BIO MATRIX EDITOR */}
        {studioSection === 'bio-grid' && (
          <div className="space-y-4 text-xs max-h-[640px] overflow-y-auto pr-1">
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-bold text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.useCustomBioMatrix}
                    onChange={(e) => {
                      const nextOn = e.target.checked;
                      setTemplate((prev) => ({
                        ...prev,
                        useCustomBioMatrix: nextOn,
                        bioMatrixRows:
                          nextOn && prev.bioMatrixRows.length === 0
                            ? createDefaultBioMatrixRows()
                            : prev.bioMatrixRows,
                      }));
                    }}
                    className="w-4 h-4 rounded text-primary-container"
                  />
                  <span>Enable Custom Student Bio Rows &amp; Columns</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setTemplate((prev) => ({
                      ...prev,
                      useCustomBioMatrix: true,
                      bioMatrixRows: createDefaultBioMatrixRows(),
                    }));
                    onToast('Loaded default candidate bio matrix.');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/40 font-bold text-primary-container text-[10px] hover:bg-primary-fixed/20 cursor-pointer whitespace-nowrap"
                >
                  Load Default Matrix
                </button>
              </div>
              <p className="text-[11px] text-on-surface-variant">
                Build your own Student Bio table rows and columns, set cell column spans (1–4 columns), and click any token chip below to insert dynamic ERP fields.
              </p>
            </div>

            {activeBioTokenCellId && (
              <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-300/70 space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-amber-950">
                  Insert Token into Selected Bio Value Input
                </div>
                <div className="flex flex-wrap gap-1">
                  {BIO_TOKEN_CHIPS.map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => insertTokenIntoBioCell(tok)}
                      className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[10px] font-mono text-primary-container hover:bg-primary-fixed/30 cursor-pointer"
                    >
                      +{tok}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              {template.bioMatrixRows.map((row, rIdx) => (
                <div
                  key={row.id}
                  className="p-3 rounded-xl bg-white border border-outline-variant/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-outline-variant/15">
                    <span className="font-bold text-primary-container text-[11px]">
                      Bio Row #{rIdx + 1} ({row.cells.length} cell{row.cells.length !== 1 ? 's' : ''})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleAddBioCell(row.id)}
                        className="px-2 py-0.5 rounded bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        + Cell
                      </button>
                      <button
                        type="button"
                        disabled={rIdx === 0}
                        onClick={() => handleMoveBioRow(rIdx, -1)}
                        className="p-1 rounded bg-surface-container-low border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                        title="Move Row Up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={rIdx === template.bioMatrixRows.length - 1}
                        onClick={() => handleMoveBioRow(rIdx, 1)}
                        className="p-1 rounded bg-surface-container-low border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                        title="Move Row Down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBioRow(row.id)}
                        className="p-1 rounded text-error hover:bg-error-container/20 cursor-pointer"
                        title="Delete Row"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {row.cells.map((cell) => (
                      <div
                        key={cell.id}
                        className="grid grid-cols-12 gap-1.5 items-center bg-surface-container-low/60 p-2 rounded-lg border border-outline-variant/20"
                      >
                        <input
                          type="text"
                          value={cell.label}
                          onChange={(e) =>
                            handleUpdateBioCell(row.id, cell.id, { label: e.target.value })
                          }
                          placeholder="Label"
                          className="col-span-4 px-2 py-1 rounded bg-white border border-outline-variant/30 font-semibold"
                        />
                        <input
                          type="text"
                          value={cell.valueTemplate}
                          onFocus={() => setActiveBioTokenCellId(cell.id)}
                          onChange={(e) =>
                            handleUpdateBioCell(row.id, cell.id, { valueTemplate: e.target.value })
                          }
                          placeholder="{{studentName}}"
                          className="col-span-5 px-2 py-1 rounded bg-white border border-outline-variant/30 font-mono text-[11px]"
                        />
                        <select
                          value={cell.colSpan || 1}
                          onChange={(e) =>
                            handleUpdateBioCell(row.id, cell.id, {
                              colSpan: Number(e.target.value),
                            })
                          }
                          className="col-span-2 px-1 py-1 rounded bg-white border border-outline-variant/30 font-mono text-[10px]"
                          title="Column Span"
                        >
                          <option value={1}>1 Col</option>
                          <option value={2}>2 Col</option>
                          <option value={3}>3 Col</option>
                          <option value={4}>4 Col</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteBioCell(row.id, cell.id)}
                          disabled={row.cells.length <= 1}
                          className="col-span-1 p-1 text-error hover:bg-error-container/20 rounded disabled:opacity-35 cursor-pointer flex justify-center"
                          title="Remove Cell"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddBioRow}
              className="w-full py-2 rounded-xl border border-dashed border-primary-container/50 text-primary-container hover:bg-primary-fixed/20 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Custom Bio Row</span>
            </button>
          </div>
        )}

        {/* SECTION 3: MARKS TABLE COLUMNS, GROUPED HEADERS & SECTION ORDER */}
        {studioSection === 'columns' && (
          <div className="space-y-4 text-xs max-h-[640px] overflow-y-auto pr-1">
            {/* Paired Subject Paper & Component Split Mode */}
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Combined Paper &amp; Column Split Mode
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({
                      ...prev,
                      combinedPaperDisplayMode: 'merged-total-gp',
                    }))
                  }
                  className={`p-2 rounded-lg border text-left cursor-pointer ${
                    template.combinedPaperDisplayMode === 'merged-total-gp'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container font-bold'
                      : 'border-outline-variant/30 bg-white'
                  }`}
                >
                  <div>Merged 1st+2nd Paper</div>
                  <div className="text-[10px] opacity-80">Vertical rowSpan total &amp; GP</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({
                      ...prev,
                      combinedPaperDisplayMode: 'individual-rows',
                    }))
                  }
                  className={`p-2 rounded-lg border text-left cursor-pointer ${
                    template.combinedPaperDisplayMode === 'individual-rows'
                      ? 'border-primary-container bg-primary-fixed/25 text-primary-container font-bold'
                      : 'border-outline-variant/30 bg-white'
                  }`}
                >
                  <div>Individual Paper Rows</div>
                  <div className="text-[10px] opacity-80">Unmerged separate rows</div>
                </button>
              </div>
            </div>

            {/* Marks Table Columns Selector + Ordering */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                  Marks Table Columns ({template.tableColumnOrder.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTemplate((prev) => ({
                        ...prev,
                        showSlCol: true,
                        tableColumnOrder: [...SPLIT_MARKS_COLUMNS],
                      }))
                    }
                    className="text-[10px] font-bold text-secondary hover:underline cursor-pointer"
                  >
                    Split Mode (SL/CQ/MCQ/Prac)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTemplate((prev) => ({
                        ...prev,
                        tableColumnOrder: [...DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER],
                      }))
                    }
                    className="text-[10px] font-bold text-primary-container hover:underline cursor-pointer"
                  >
                    Reset Classic
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ALL_COLUMN_KEYS.map((colKey) => {
                  const active = template.tableColumnOrder.includes(colKey);
                  return (
                    <button
                      key={colKey}
                      type="button"
                      onClick={() => toggleTableColumnKey(colKey)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-primary-container text-on-primary border-primary-container'
                          : 'bg-white text-on-surface-variant border-outline-variant/40 hover:border-primary-container'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {TABLE_COLUMN_DISPLAY_NAMES[colKey]}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5 pt-1">
                {template.tableColumnOrder.map((colKey, idx) => (
                  <div
                    key={colKey}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/20"
                  >
                    <span className="font-medium text-on-surface truncate">
                      {idx + 1}. {TABLE_COLUMN_DISPLAY_NAMES[colKey]}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTableColumnOrder(idx, -1)}
                        className="p-1 rounded bg-white border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                        title="Move Column Left"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === template.tableColumnOrder.length - 1}
                        onClick={() => moveTableColumnOrder(idx, 1)}
                        className="p-1 rounded bg-white border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                        title="Move Column Right"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Grouped Super-Headers Editor */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                  Grouped Super-Headers (Multi-Column Span)
                </span>
                <button
                  type="button"
                  onClick={handleAddHeaderGroup}
                  className="px-2 py-1 rounded-lg bg-primary-container text-on-primary text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Group Header</span>
                </button>
              </div>
              {template.marksHeaderGroups.length === 0 ? (
                <div className="p-2.5 rounded-lg border border-dashed border-outline-variant/40 text-[11px] text-on-surface-variant">
                  No super-headers active. Add one to span consecutive columns under a shared top header (e.g. &ldquo;Marks Obtained&rdquo; across CQ, MCQ, Prac).
                </div>
              ) : (
                <div className="space-y-2">
                  {template.marksHeaderGroups.map((grp) => (
                    <div
                      key={grp.id}
                      className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={grp.label}
                          onChange={(e) =>
                            handleUpdateHeaderGroup(grp.id, { label: e.target.value })
                          }
                          placeholder="Super Header Title"
                          className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 font-bold"
                        />
                        <input
                          type="color"
                          value={grp.bgColor || '#e2e8f0'}
                          onChange={(e) =>
                            handleUpdateHeaderGroup(grp.id, { bgColor: e.target.value })
                          }
                          className="w-7 h-7 rounded border border-outline-variant/30 cursor-pointer"
                          title="Header Shade Color"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteHeaderGroup(grp.id)}
                          className="p-1 text-error hover:bg-error-container/20 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {template.tableColumnOrder.map((colKey) => {
                          const included = grp.columnKeys.includes(colKey);
                          return (
                            <button
                              key={colKey}
                              type="button"
                              onClick={() => handleToggleColumnInGroup(grp.id, colKey)}
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                                included
                                  ? 'bg-secondary text-on-secondary border-secondary'
                                  : 'bg-white text-on-surface-variant border-outline-variant/30'
                              }`}
                            >
                              {colKey.toUpperCase()}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section Order */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                  Section Order on A4 Page
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTemplate((prev) => ({
                      ...prev,
                      sectionOrder: [...DEFAULT_MARKSHEET_SECTION_ORDER],
                    }))
                  }
                  className="text-[10px] font-bold text-primary-container hover:underline cursor-pointer"
                >
                  Reset Order
                </button>
              </div>
              <div className="space-y-1.5">
                {template.sectionOrder.map((secId, idx) => (
                  <div
                    key={secId}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/20"
                  >
                    <span className="font-medium text-on-surface truncate">
                      {idx + 1}. {SECTION_DISPLAY_NAMES[secId]}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSectionOrder(idx, -1)}
                        className="p-1 rounded bg-white border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === template.sectionOrder.length - 1}
                        onClick={() => moveSectionOrder(idx, 1)}
                        className="p-1 rounded bg-white border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={template.sideBySideBioAndScale}
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      sideBySideBioAndScale: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 rounded text-primary-container"
                />
                <span>Place Bio &amp; Grading Scale Side-by-Side</span>
              </label>
            </div>

            {/* Visibility Toggles */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Student Profile &amp; Transcript Fields
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'showStudentPhoto', label: 'Student Photo' },
                    { key: 'showBanglaName', label: 'Bangla Name' },
                    { key: 'showFatherMother', label: 'Parents Names' },
                    { key: 'showRollReg', label: 'Roll & Board Reg' },
                    { key: 'showClassSectionGroup', label: 'Class / Section / Group' },
                    { key: 'showSystemId', label: 'Student System ID' },
                    { key: 'showDateOfBirth', label: 'Date of Birth' },
                    { key: 'showGradingScale', label: 'Board Grading Chart' },
                    { key: 'showWorkingDaysBox', label: 'Working Days Box' },
                    { key: 'showDaysPresentBox', label: 'Days Present Box' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 cursor-pointer font-medium"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(template[item.key])}
                      onChange={(e) =>
                        setTemplate((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="w-4 h-4 rounded text-primary-container"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Marks Table &amp; Result Blocks
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'showHeader', label: 'School Crest & Header' },
                    { key: 'showSlCol', label: 'SL. No. Column' },
                    { key: 'showSubjectCode', label: 'Subject Code Col' },
                    { key: 'showFullMarksCol', label: 'Full Marks Col' },
                    { key: 'showPassMarksCol', label: 'Pass Marks Col' },
                    { key: 'showHighestMarksCol', label: 'Highest Mark Col (Cohort Max)' },
                    { key: 'showCombinedPaperDetails', label: '1st/2nd Paper Sub-line' },
                    { key: 'showGradePointCol', label: 'Grade Point (GP) Col' },
                    { key: 'separateFourthSubjectRow', label: 'Separate 4th Subject Section' },
                    { key: 'showCoreGpaAndBonus', label: 'Core GPA & 4th Bonus' },
                    { key: 'showMeritRank', label: 'Class & Sec Merit Rank' },
                    { key: 'showAttendanceConduct', label: 'Attendance & Remarks' },
                    { key: 'showQrVerification', label: 'QR Verification Code' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 cursor-pointer font-medium"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(template[item.key])}
                      onChange={(e) =>
                        setTemplate((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="w-4 h-4 rounded text-primary-container"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 4: CUSTOM N x M TABLE COMPOSER, RICH TEXT BLOCKS & CUSTOM FIELDS */}
        {studioSection === 'custom-fields' && (
          <div className="space-y-5 text-xs max-h-[640px] overflow-y-auto pr-1">
            {/* N x M Interactive Table Block Composer */}
            <CustomTableComposer
              tables={template.customTableBlocks}
              placementOptions={[
                { value: 'below-header', label: 'Below Header' },
                { value: 'above-table', label: 'Above Marks Table' },
                { value: 'below-summary', label: 'Below Summary' },
                { value: 'above-signatures', label: 'Above Signatories' },
              ]}
              defaultPlacement="above-signatures"
              onChange={(nextTables) =>
                setTemplate((prev) => ({
                  ...prev,
                  customTableBlocks: nextTables,
                }))
              }
            />

            {/* Rich Text / Notice Blocks */}
            <form
              onSubmit={handleAddCustomTextBlock}
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-3"
            >
              <div className="font-bold text-on-surface">
                Add Rich Text / Notice Block
              </div>
              <input
                type="text"
                value={newBlockTitle}
                onChange={(e) => setNewBlockTitle(e.target.value)}
                placeholder="Optional Block Heading (e.g. Controller's Note)"
                className="w-full px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
              />
              <textarea
                required
                rows={3}
                value={newBlockContent}
                onChange={(e) => setNewBlockContent(e.target.value)}
                placeholder="Write custom mail-merge text... Click any token below (supports {{token}} or #token)"
                className="w-full px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold text-on-surface-variant uppercase">
                    Mail-Merge Field Inserter
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTokenSyntax('curly')}
                      className={`px-2 py-0.5 rounded font-mono cursor-pointer ${
                        tokenSyntax === 'curly'
                          ? 'bg-primary-container text-on-primary font-bold'
                          : 'bg-white border border-outline-variant/30 text-on-surface-variant'
                      }`}
                    >
                      {'{{token}}'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTokenSyntax('hash')}
                      className={`px-2 py-0.5 rounded font-mono cursor-pointer ${
                        tokenSyntax === 'hash'
                          ? 'bg-primary-container text-on-primary font-bold'
                          : 'bg-white border border-outline-variant/30 text-on-surface-variant'
                      }`}
                    >
                      #token
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {MAIL_MERGE_TOKENS.map((def) => {
                    const tok = tokenSyntax === 'curly' ? def.token : def.hashAlias;
                    return (
                      <button
                        key={def.token}
                        type="button"
                        title={`${def.label} (e.g. ${def.sample})`}
                        onClick={() =>
                          setNewBlockContent((prev) => (prev ? `${prev} ${tok}` : tok))
                        }
                        className="px-2 py-0.5 rounded bg-white border border-outline-variant/40 text-[10px] font-mono text-primary-container hover:bg-primary-fixed/30 cursor-pointer"
                      >
                        +{tok}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowDatasetJson((p) => !p)}
                  className="text-[11px] font-bold text-secondary hover:underline cursor-pointer"
                >
                  {showDatasetJson
                    ? 'Hide Live Marksheet JSON Dataset Context'
                    : 'Inspect Live Marksheet JSON Dataset Context'}
                </button>
                {showDatasetJson && activeResult && (
                  <pre className="mt-2 p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[10px] font-mono max-h-44 overflow-auto">
                    {JSON.stringify(
                      {
                        institution: {
                          schoolName: cmsConfig.schoolName,
                          eiin: cmsConfig.eiin,
                          boardCode: cmsConfig.boardCode,
                          principalName: cmsConfig.principalName,
                        },
                        studentBio: {
                          fullName: activeStudent?.fullName || activeResult.studentName,
                          banglaName: activeStudent?.banglaName || '',
                          systemId: activeResult.systemId,
                          rollNumber: activeResult.rollNumber,
                          registrationNumber: activeResult.registrationNumber,
                          className: activeResult.className,
                          sectionName: activeResult.sectionName,
                          group: activeResult.group,
                          shift: activeResult.shift,
                          fatherName: activeResult.fatherName,
                          motherName: activeResult.motherName,
                        },
                        academicPerformance: {
                          gradingMode: activeResult.gradingMode || 'gpa',
                          totalMarksObtained: activeResult.totalMarksObtained,
                          totalFullMarks: activeResult.totalFullMarks,
                          finalGPA: activeResult.finalGPA,
                          finalLetterGrade: activeResult.finalLetterGrade,
                          classRank: activeResult.classRank,
                          sectionRank: activeResult.sectionRank,
                          subjectsCount: activeResult.subjects.length,
                        },
                        resolvedMergeSample: buildMailMergeContext({
                          cmsConfig,
                          student: activeStudent,
                          exam: currentExam,
                          result: activeResult,
                          marksheetMeta: activeStudentMeta,
                        }),
                      },
                      null,
                      2
                    )}
                  </pre>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newBlockPlacement}
                  onChange={(e) =>
                    setNewBlockPlacement(
                      e.target.value as MarksheetCustomTextBlock['placement']
                    )
                  }
                  className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                >
                  <option value="below-header">Below Header</option>
                  <option value="above-table">Above Marks Table</option>
                  <option value="below-summary">Below Summary</option>
                  <option value="above-signatures">Above Signatories</option>
                </select>
                <select
                  value={newBlockAlign}
                  onChange={(e) =>
                    setNewBlockAlign(e.target.value as 'left' | 'center' | 'right')
                  }
                  className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                >
                  <option value="left">Align Left</option>
                  <option value="center">Align Center</option>
                  <option value="right">Align Right</option>
                </select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={newBlockBordered}
                  onChange={(e) => setNewBlockBordered(e.target.checked)}
                />
                <span>Render inside bordered card box</span>
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-primary-container text-on-primary font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Rich Text Block</span>
              </button>
            </form>

            {template.customTextBlocks.length > 0 && (
              <div className="space-y-2">
                <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                  Active Text Blocks ({template.customTextBlocks.length})
                </div>
                {template.customTextBlocks.map((blk) => (
                  <div
                    key={blk.id}
                    className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-bold text-on-surface text-[11px]">
                        {blk.title || 'Custom Text Block'} ·{' '}
                        <span className="font-mono text-on-surface-variant">{blk.placement}</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant line-clamp-2">
                        {blk.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomBlock(blk.id)}
                      className="p-1.5 text-error hover:bg-error-container/20 rounded-lg cursor-pointer shrink-0"
                      title="Remove Text Block"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Custom Key-Value Fields Builder */}
            <form
              onSubmit={handleAddCustomField}
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-3"
            >
              <div className="font-bold text-on-surface">Add Custom Field to Bio / Footer</div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Field Label *
                </label>
                <input
                  type="text"
                  required
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="e.g. Result Publish Date, House Name, Next Term Starts"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Data Scope
                  </label>
                  <select
                    value={newFieldScope}
                    onChange={(e) =>
                      setNewFieldScope(e.target.value as 'exam-wide' | 'per-student')
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                  >
                    <option value="per-student">Per-Student Value</option>
                    <option value="exam-wide">Same For All Students</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Placement
                  </label>
                  <select
                    value={newFieldPlacement}
                    onChange={(e) =>
                      setNewFieldPlacement(e.target.value as 'student-grid' | 'footer-notes')
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-semibold"
                  >
                    <option value="student-grid">Top Candidate Bio Grid</option>
                    <option value="footer-notes">Bottom Remarks Card</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  {newFieldScope === 'exam-wide' ? 'Value *' : 'Default Value (Optional)'}
                </label>
                <input
                  type="text"
                  value={newFieldDefault}
                  onChange={(e) => setNewFieldDefault(e.target.value)}
                  placeholder={
                    newFieldScope === 'exam-wide'
                      ? 'e.g. 25 March 2026'
                      : 'Optional fallback if not set per student'
                  }
                  className="w-full px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-secondary text-on-secondary font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Custom Bio / Footer Field</span>
              </button>
            </form>

            {template.customFields.length > 0 && (
              <div className="space-y-2">
                <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                  Active Custom Fields ({template.customFields.length})
                </div>
                <div className="space-y-2">
                  {template.customFields.map((field) => (
                    <div
                      key={field.id}
                      className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-on-surface truncate">{field.label}</div>
                        <div className="text-[10px] text-on-surface-variant font-mono">
                          {field.scope === 'exam-wide' ? 'Exam-Wide' : 'Per-Student'} &bull;{' '}
                          {field.placement === 'student-grid' ? 'Bio Grid' : 'Footer Box'}
                          {field.defaultValue ? ` • "${field.defaultValue}"` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomField(field.id)}
                        className="p-1.5 text-error hover:bg-error-container/20 rounded-lg cursor-pointer shrink-0"
                        title="Remove Field"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION 5: FULL TEXT & LABELS EDITOR */}
        {studioSection === 'labels' && (
          <div className="space-y-4 text-xs max-h-[640px] overflow-y-auto pr-1">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              <span className="text-[11px] font-medium">
                Tip: Turn on <strong>Click-to-Edit</strong> above the preview to click any text box for inline typing, font, size, or hiding.
              </span>
              <button
                type="button"
                onClick={() => {
                  setTemplate((prev) => ({
                    ...prev,
                    labels: { ...DEFAULT_MARKSHEET_LABELS },
                  }));
                  onToast('Reset all marksheet labels to default copy.');
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[10px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {hiddenBoxKeys.length > 0 && (
              <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-300 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    Hidden Elements ({hiddenBoxKeys.length})
                  </span>
                  <button
                    type="button"
                    onClick={restoreAllHiddenBoxes}
                    className="text-[10px] font-bold text-primary-container hover:underline cursor-pointer"
                  >
                    Restore All
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {hiddenBoxKeys.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => restoreHiddenBox(key)}
                      className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-semibold text-slate-800 hover:border-primary-container inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3 text-primary-container" />
                      <span>{key.replace(/Override$|Label$|Title$/, '')}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Header Overrides */}
            <div className="space-y-2">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Institution &amp; Exam Header Text
              </div>
              <input
                type="text"
                value={template.labels.schoolNameOverride}
                onChange={(e) => updateLabel('schoolNameOverride', e.target.value)}
                placeholder={`School Name Override (Default: ${cmsConfig.schoolName})`}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
              />
              <input
                type="text"
                value={template.labels.schoolMetaOverride}
                onChange={(e) => updateLabel('schoolMetaOverride', e.target.value)}
                placeholder="Address / EIIN / Board Code Override"
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
              />
              <input
                type="text"
                value={template.boardTitle}
                onChange={(e) => updateTemplateField({ boardTitle: e.target.value })}
                placeholder="Optional Board / Trust Banner Line"
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={template.headerSubtitle}
                  onChange={(e) => updateTemplateField({ headerSubtitle: e.target.value })}
                  placeholder="Transcript Badge Title"
                  className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
                <input
                  type="text"
                  value={template.labels.examTitleOverride}
                  onChange={(e) => updateLabel('examTitleOverride', e.target.value)}
                  placeholder="Exam Title Override"
                  className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Default Term Working Days
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={template.defaultWorkingDays ?? ''}
                  placeholder="e.g. 120"
                  onChange={(e) =>
                    setTemplate((prev) => ({
                      ...prev,
                      defaultWorkingDays: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                />
              </div>
            </div>

            {/* Bio Grid Labels */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Candidate Bio &amp; Grading Labels
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['candidateNameLabel', 'Student Name'],
                    ['fatherNameLabel', "Father's Name"],
                    ['motherNameLabel', "Mother's Name"],
                    ['classLabel', 'Class Label'],
                    ['sectionLabel', 'Section Label'],
                    ['groupLabel', 'Group Label'],
                    ['rollLabel', 'Roll Label'],
                    ['studentIdLabel', 'Student ID'],
                    ['grandTotalLabel', 'Grand Total Row'],
                    ['rollRegLabel', 'Roll & Reg Label'],
                    ['classSectionLabel', 'Class & Section'],
                    ['groupShiftLabel', 'Group & Shift'],
                    ['dobLabel', 'Date of Birth'],
                    ['gradingScaleTitle', 'Grading Scale Title'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="text-[10px] text-on-surface-variant block mb-0.5">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={template.labels[key]}
                      onChange={(e) => updateLabel(key, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Table Headers */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Marks Table Column Headers
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['slColLabel', 'SL. No.'],
                    ['codeColLabel', 'Code'],
                    ['subjectColLabel', 'Subject'],
                    ['fullColLabel', 'Full'],
                    ['passColLabel', 'Pass'],
                    ['ctColLabel', 'CT'],
                    ['cqColLabel', 'CQ'],
                    ['mcqColLabel', 'MCQ'],
                    ['pracColLabel', 'Practical'],
                    ['totalColLabel', 'Total'],
                    ['highestColLabel', 'Highest Mark Col'],
                    ['gpColLabel', 'GP'],
                    ['gradeColLabel', 'Grade'],
                    ['gpaWithoutFourthLabel', 'GPA (w/o 4th)'],
                    ['overallGpaLabel', 'Overall GPA'],
                    ['gpAboveTwoLabel', 'GP Above 2'],
                    ['additionalSubjectHeader', 'Additional Header'],
                    ['fourthBadgeLabel', '4th Tag'],
                    ['fourthSectionLabel', '4th Sub Section'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="text-[10px] text-on-surface-variant block mb-0.5">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={template.labels[key]}
                      onChange={(e) => updateLabel(key, e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Summary, Remarks & Footer */}
            <div className="space-y-2 pt-2 border-t border-outline-variant/20">
              <div className="font-bold text-on-surface-variant uppercase text-[10px] tracking-wider">
                Summary, Remarks &amp; Footer Copy
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['aggregateTitle', 'Aggregate Header'],
                    ['gpaTitle', 'GPA Header'],
                    ['meritTitle', 'Merit Header'],
                    ['passedStatusText', 'Passed Status'],
                    ['failedStatusText', 'Failed Status'],
                    ['qrTitle', 'QR Heading'],
                    ['defaultStudentType', 'Student Type Default'],
                    ['guardianSignatureLabel', 'Guardian Signature'],
                    ['classTeacherSignatureLabel', 'Class Teacher Signature'],
                    ['headmasterSignatureLabel', 'Headmaster / Principal'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="text-[10px] text-on-surface-variant block mb-0.5">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={template.labels[key]}
                      onChange={(e) => updateLabel(key, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="text-[10px] text-on-surface-variant block mb-0.5">
                  Default Passed Remark
                </label>
                <textarea
                  rows={2}
                  value={template.labels.defaultPassRemark}
                  onChange={(e) => updateLabel('defaultPassRemark', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="text-[10px] text-on-surface-variant block mb-0.5">
                  Default Failed Remark
                </label>
                <textarea
                  rows={2}
                  value={template.labels.defaultFailRemark}
                  onChange={(e) => updateLabel('defaultFailRemark', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="text-[10px] text-on-surface-variant block mb-0.5">
                  Bottom Footer Disclaimer / Note
                </label>
                <input
                  type="text"
                  value={template.labels.footerNoteText}
                  onChange={(e) => updateLabel('footerNoteText', e.target.value)}
                  placeholder="e.g. This computer-generated transcript is verified via QR."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
            </div>
          </div>
        )}

        {/* SECTION 6: SIGNATORIES */}
        {studioSection === 'signatories' && (
          <div className="space-y-3 text-xs max-h-[640px] overflow-y-auto pr-1">
            <div className="p-2.5 rounded-xl bg-primary-fixed/20 border border-primary-container/25 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-on-surface">
                All enabled signatories below render dynamically on BD Board, NCTB Classic, and Custom Builder.
              </span>
              <button
                type="button"
                onClick={() => {
                  setSignatories([
                    {
                      id: `sig-guardian-${Date.now().toString(36)}`,
                      title: "Guardian's Signature",
                      name: '',
                      designation: '',
                      enabled: true,
                    },
                    {
                      id: `sig-teacher-${Date.now().toString(36)}`,
                      title: "Class Teacher's Signature",
                      name: 'Class Teacher',
                      designation: '',
                      enabled: true,
                    },
                    {
                      id: `sig-head-${Date.now().toString(36)}`,
                      title: 'Headmaster / Principal',
                      name: 'Principal / Headmaster',
                      designation: `${cmsConfig.schoolName} & Seal`,
                      enabled: true,
                    },
                  ]);
                  onToast('Loaded default BD Board 3-column signatories.');
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-primary-container/30 text-[10px] font-bold text-primary-container hover:bg-primary-fixed/30 cursor-pointer shrink-0 whitespace-nowrap"
              >
                Load BD Board Defaults
              </button>
            </div>
            {signatories.map((sig, idx) => (
              <div
                key={sig.id}
                className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={sig.title}
                    onChange={(e) => {
                      const next = [...signatories];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setSignatories(next);
                    }}
                    placeholder="Role Title (e.g. Class Teacher)"
                    className="font-bold text-primary-container bg-white px-2.5 py-1 rounded-lg border border-outline-variant/30 flex-1"
                  />
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={sig.enabled}
                      onChange={(e) => {
                        const next = [...signatories];
                        next[idx] = { ...next[idx], enabled: e.target.checked };
                        setSignatories(next);
                      }}
                    />
                    <span>Show</span>
                  </label>
                  {signatories.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSignatories((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1 text-error hover:bg-error-container/20 rounded cursor-pointer"
                      title="Remove Signatory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={sig.name}
                    onChange={(e) => {
                      const next = [...signatories];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setSignatories(next);
                    }}
                    placeholder="Signatory Name"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-medium"
                  />
                  <select
                    value=""
                    onChange={(e) => {
                      const picked = teachers.find((t) => t.id === e.target.value);
                      if (!picked) return;
                      const next = [...signatories];
                      next[idx] = {
                        ...next[idx],
                        name: picked.name,
                        designation: picked.designation,
                        signatureImgUrl: picked.signatureUrl || next[idx].signatureImgUrl || '',
                      };
                      setSignatories(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-medium"
                  >
                    <option value="">Pick HR Staff...</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={sig.designation || ''}
                  onChange={(e) => {
                    const next = [...signatories];
                    next[idx] = { ...next[idx], designation: e.target.value };
                    setSignatories(next);
                  }}
                  placeholder="Optional Subtitle / Designation (e.g. School Name & Seal)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-medium text-[11px]"
                />
                <MediaUploadInput
                  label="Signature Scan (PNG/Transparent)"
                  value={sig.signatureImgUrl || ''}
                  onChange={(url) => {
                    const next = [...signatories];
                    next[idx] = { ...next[idx], signatureImgUrl: url };
                    setSignatories(next);
                  }}
                  folder="erp/teachers/signatures"
                  previewShape="wide"
                  buttonLabel="Upload"
                />
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setSignatories((prev) => [
                  ...prev,
                  {
                    id: `sig-${Date.now().toString(36)}`,
                    title: 'Exam Controller',
                    name: 'Controller Name',
                    designation: 'Controller of Examinations',
                    enabled: true,
                  },
                ])
              }
              className="w-full py-2 rounded-xl border border-dashed border-outline-variant/50 text-on-surface-variant hover:text-primary-container hover:border-primary-container font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Signatory Slot</span>
            </button>
          </div>
        )}

        {/* Save Buttons */}
        <div className="pt-3 border-t border-outline-variant/20 space-y-2">
          <button
            type="button"
            onClick={handleSaveToCurrentExam}
            className="w-full py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold text-xs shadow-sm cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>Save Design to Current Exam</span>
          </button>
          {allExams.length > 1 && (
            <button
              type="button"
              onClick={handleApplyToAllExams}
              className="w-full py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <CopyCheck className="w-3.5 h-3.5" />
              <span>Apply Design Template to All Exams</span>
            </button>
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: CANDIDATE DATA OVERRIDE + LIVE CLICK-TO-EDIT A4 MARKSHEET */}
      <div className="xl:col-span-7 space-y-4">
        {/* Candidate & Action Toolbar */}
        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
            <span className="text-xs font-semibold text-on-surface-variant shrink-0">
              Candidate:
            </span>
            <select
              value={activeStudent?.id || ''}
              onChange={(e) => onChangeStudentId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
            >
              {eligibleCandidates.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.className} ({s.sectionName}) · Roll #{s.rollNumber} - {s.fullName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex rounded-xl bg-surface-container-low border border-outline-variant/40 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTemplate((prev) => ({ ...prev, orientation: 'portrait' }))}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                  template.orientation === 'portrait'
                    ? 'bg-primary-container text-on-primary shadow-2xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                title="Portrait A4 (210x297mm)"
              >
                <RectangleVertical className="w-3.5 h-3.5" />
                <span>Portrait</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setTemplate((prev) => ({
                    ...prev,
                    orientation: 'landscape',
                    density: 'compact',
                  }))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                  template.orientation === 'landscape'
                    ? 'bg-primary-container text-on-primary shadow-2xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                title="Smart 2-Column Landscape A4 (297x210mm)"
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
                <span>Landscape</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsInlineEditMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                isInlineEditMode
                  ? 'bg-amber-50 border-amber-400 text-amber-900'
                  : 'bg-surface-container-low border-outline-variant/40 text-on-surface-variant'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              <span>{isInlineEditMode ? 'Click-to-Edit: ON' : 'Click-to-Edit: OFF'}</span>
            </button>
            <button
              type="button"
              disabled={!activeResult || isDownloadingPdf}
              onClick={handleDownloadStudioPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary font-bold text-xs shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloadingPdf ? 'Generating...' : 'Download A4 PDF'}</span>
            </button>
            <button
              type="button"
              disabled={!activeResult}
              onClick={handlePrintStudio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-on-surface font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>
          </div>
        </div>

        {hiddenBoxKeys.length > 0 && (
          <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
            <span className="font-semibold text-amber-950">
              {hiddenBoxKeys.length} text box{hiddenBoxKeys.length > 1 ? 'es' : ''} hidden on canvas
            </span>
            <button
              type="button"
              onClick={restoreAllHiddenBoxes}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-950 hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Restore All Hidden Boxes</span>
            </button>
          </div>
        )}

        {/* Per-Student Attendance, Conduct, Type, Merit & Remark Overrides */}
        {activeStudent && (
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 space-y-3 text-xs no-print">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/15 pb-2.5">
              <div className="flex items-center gap-2 font-bold text-on-surface">
                <UserCheck className="w-4 h-4 text-secondary" />
                <span>
                  Per-Student Transcript Entry — {activeStudent.fullName} (Roll #
                  {activeStudent.rollNumber})
                </span>
              </div>
              <button
                type="button"
                onClick={handleSaveStudentMeta}
                className="px-3 py-1.5 rounded-lg bg-secondary text-on-secondary font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Save Student Data</span>
              </button>
            </div>

            {/* Optional Attendance Auto-Fill Checkbox (Unchecked by default) */}
            <div className="p-3 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoFillAttChecked}
                  onChange={(e) => setAutoFillAttChecked(e.target.checked)}
                  className="w-4 h-4 rounded accent-primary-container"
                />
                <span>Auto-fill Working Days &amp; Days Present from Daily Attendance</span>
              </label>
              {autoFillAttChecked && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={attFromDate}
                    onChange={(e) => setAttFromDate(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 text-xs font-mono tabular-nums"
                  />
                  <span className="text-[11px] text-on-surface-variant">to</span>
                  <input
                    type="date"
                    value={attToDate}
                    onChange={(e) => setAttToDate(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 text-xs font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={attSyncBusy}
                    onClick={handleSyncAttendanceToMarksheet}
                    className="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {attSyncBusy ? 'Syncing...' : 'Sync All Students'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                  Working Days
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={activeStudentMeta.workingDays ?? ''}
                  placeholder={
                    template.defaultWorkingDays !== undefined
                      ? String(template.defaultWorkingDays)
                      : 'e.g. 120'
                  }
                  onChange={(e) =>
                    updateActiveStudentMeta({
                      workingDays: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                  Days Present
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={activeStudentMeta.daysPresent ?? ''}
                  placeholder="e.g. 114"
                  onChange={(e) =>
                    updateActiveStudentMeta({
                      daysPresent: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                  Student Type
                </label>
                <select
                  value={activeStudentMeta.studentType ?? ''}
                  onChange={(e) =>
                    updateActiveStudentMeta({
                      studentType: e.target.value || undefined,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  <option value="">Default ({template.labels.defaultStudentType || 'Regular'})</option>
                  <option value="Regular">Regular</option>
                  <option value="Irregular">Irregular</option>
                  <option value="Private">Private</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                  Merit Override
                </label>
                <input
                  type="text"
                  value={activeStudentMeta.meritPositionOverride ?? ''}
                  placeholder="Auto (e.g. 1st / N/A)"
                  onChange={(e) =>
                    updateActiveStudentMeta({
                      meritPositionOverride: e.target.value || undefined,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                  Conduct / Behavior
                </label>
                <input
                  type="text"
                  value={activeStudentMeta.conduct ?? ''}
                  placeholder="e.g. Good"
                  onChange={(e) => updateActiveStudentMeta({ conduct: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                  Promotion Note
                </label>
                <input
                  type="text"
                  value={activeStudentMeta.promotionStatus ?? ''}
                  placeholder="Auto from result"
                  onChange={(e) => updateActiveStudentMeta({ promotionStatus: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-on-surface-variant mb-1">
                Class Teacher&apos;s Remark (Optional Override)
              </label>
              <input
                type="text"
                value={activeStudentMeta.teacherRemark ?? ''}
                placeholder="Leave blank for automatic result-based remark..."
                onChange={(e) => updateActiveStudentMeta({ teacherRemark: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
              />
            </div>

            {perStudentCustomFields.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-outline-variant/15">
                {perStudentCustomFields.map((field) => (
                  <div key={field.id}>
                    <label className="block text-[10px] font-semibold text-primary-container mb-1">
                      {field.label}
                    </label>
                    <input
                      type="text"
                      value={activeStudentMeta.customValues?.[field.id] ?? ''}
                      placeholder={field.defaultValue || `Enter ${field.label}`}
                      onChange={(e) => updateActiveStudentCustomVal(field.id, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Live Click-to-Edit A4 Marksheet Canvas */}
        {activeResult ? (
          <div className="flex justify-center overflow-x-auto pb-2 print:overflow-visible print:pb-0">
            <MarksheetDocument
              sheetRef={studioSheetRef}
              result={activeResult}
              exam={currentExam}
              student={activeStudent}
              academicClasses={academicClasses}
              cmsConfig={cmsConfig}
              qrCodeDataUrl={qrDataUrl}
              templateOverride={buildCleanTemplatePayload()}
              metaOverride={activeStudentMeta}
              bgUrlOverride={bgUrl}
              stationeryModeOverride={stationeryMode}
              signatoriesOverride={signatories}
              subjectHighestMarksOverride={computeSubjectHighestMarksMap(
                (currentExam.savedTabulation?.records?.length
                  ? currentExam.savedTabulation.records
                  : Array.from(rankedMap.values())
                ).filter(
                  (r) => !activeResult.className || r.className === activeResult.className
                )
              )}
              isInlineEditMode={isInlineEditMode}
              onUpdateLabel={updateLabel}
              onUpdateLabelStyle={updateLabelStyle}
              onUpdateTemplateField={updateTemplateField}
              onUpdateCustomBlock={handleUpdateCustomBlock}
              onUpdateCustomBlockStyle={handleUpdateCustomBlockStyle}
              onRemoveCustomBlock={handleRemoveCustomBlock}
            />
          </div>
        ) : (
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-8 text-center text-xs text-on-surface-variant">
            No candidates found for this examination target scope yet.
          </div>
        )}
      </div>
    </div>
  );
}
