'use client';

import React, { useEffect, useState } from 'react';
import {
  AcademicClass,
  BdBoardColumnWidths,
  BdBoardGeometryConfig,
  BioTableRowSchema,
  CMSConfig,
  CustomTableBlockSchema,
  Exam,
  ExamResultRecord,
  MarksTableGroupHeaderSchema,
  MarksheetCustomTextBlock,
  MarksheetFontId,
  MarksheetLabelsConfig,
  MarksheetLabelStyle,
  MarksheetSectionId,
  MarksheetTableColumnKey,
  MarksheetTemplate,
  Signatory,
  Student,
  StudentMarksheetMeta,
} from '@/lib/types';
import {
  MARKSHEET_FONT_OPTIONS,
  resolveMarksheetFontCss,
} from '@/lib/marksheet-fonts';
import { registerGlobalMarksheetPrintCalibrator } from '@/lib/marksheet-pdf';
import {
  findAcademicClassForContext,
  formatCleanMark,
  formatDateDDMMYYYY,
} from '@/lib/academic-helpers';
import { buildMailMergeContext, resolveMailMergeText } from '@/lib/mail-merge';
import CustomTableBlockRenderer from '@/components/common/CustomTableBlockRenderer';
import { computeSubjectHighestMarksMap } from '@/lib/exam-reports';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Award,
  Bold,
  CheckCircle2,
  EyeOff,
  Italic,
  Minus,
  Plus,
  QrCode,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

export const DEFAULT_MARKSHEET_SECTION_ORDER: MarksheetSectionId[] = [
  'header',
  'bio',
  'table',
  'summary',
  'attendance',
  'custom-blocks',
  'signatures',
];

export const DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER: MarksheetTableColumnKey[] = [
  'code',
  'subject',
  'full',
  'pass',
  'components',
  'total',
  'highest',
  'gp',
  'grade',
];

export const DEFAULT_MARKSHEET_LABELS: Required<MarksheetLabelsConfig> = {
  schoolNameOverride: '',
  schoolMetaOverride: '',
  examTitleOverride: '',
  candidateNameLabel: 'Student Name',
  rollRegLabel: 'Class Roll & Reg No.',
  rollPrefix: 'Roll #',
  regPrefix: 'Reg:',
  fatherNameLabel: "Father's Name",
  motherNameLabel: "Mother's Name",
  classSectionLabel: 'Class & Section',
  groupShiftLabel: 'Group & Shift',
  studentIdLabel: 'Student ID',
  rollLabel: 'Roll',
  classLabel: 'Class',
  sectionLabel: 'Section',
  groupLabel: 'Group',
  grandTotalLabel: 'Grand Total',
  dobLabel: 'Date of Birth',
  gradingScaleTitle: 'Board Grading Scale',
  codeColLabel: 'Code',
  subjectColLabel: 'Subject Name',
  fullColLabel: 'Full',
  passColLabel: 'Pass',
  ctColLabel: 'CT',
  cqColLabel: 'CQ',
  mcqColLabel: 'MCQ',
  pracColLabel: 'Prac',
  convertedSubtotalColLabel: 'Conv.',
  totalColLabel: 'Total',
  highestColLabel: 'Highest',
  gpColLabel: 'GP',
  gradeColLabel: 'Grade',
  fourthBadgeLabel: '4th Sub',
  fourthSectionLabel: 'Additional / 4th Subject (Optional)',
  aggregateTitle: 'Aggregate Performance',
  marksUnitLabel: 'Marks',
  scoreRatioLabel: 'Score Ratio:',
  gpaTitle: 'Grade Point Average (GPA)',
  gradePrefixLabel: 'Grade:',
  coreGpaLabel: 'Core GPA:',
  fourthBonusLabel: '4th Bonus:',
  meritTitle: 'Merit Standing & Outcome',
  classRankLabel: 'Class Rank:',
  sectionRankLabel: 'Sec Rank:',
  passedStatusText: 'PASSED / PROMOTED',
  failedStatusText: 'FAILED',
  workingDaysLabel: 'Working Days:',
  daysPresentLabel: 'Days Present:',
  conductLabel: 'Behavior & Conduct:',
  remarkTitle: "Class Teacher's Remark:",
  defaultPassRemark:
    'Demonstrated commendable academic diligence, discipline, and steady classroom progress.',
  defaultFailRemark:
    'Requires focused remedial practice and regular attendance in weaker subject areas.',
  qrTitle: 'Digital Verification',
  qrSubtitle: 'Scan QR code to verify official academic record.',
  footerNoteText: '',
  slColLabel: 'SL. No.',
  gpaWithoutFourthLabel: 'GPA (without additional subject)',
  overallGpaLabel: 'GPA',
  gpAboveTwoLabel: 'GP above 2',
  additionalSubjectHeader: 'Additional Subject :',
  guardianSignatureLabel: "Guardian's Signature",
  classTeacherSignatureLabel: "Class Teacher's Signature",
  headmasterSignatureLabel: 'Headmaster / Principal',
  defaultStudentType: 'Regular',
  serialPrefixLabel: 'Serial No.',
  studentIdPrefixLabel: 'Student ID:',
  scaleLetterGradeLabel: 'Letter Grade',
  scaleIntervalLabel: 'Class Interval (%)',
  scaleGradePointLabel: 'Grade Point',
  bdNameLabel: 'Name of Student',
  bdFatherLabel: "Father's Name",
  bdMotherLabel: "Mother's Name",
  bdDobLabel: 'Date of Birth',
  bdRegLabel: 'Registration No.',
  bdStudentTypeLabel: 'Type of Student',
  bdClassLabel: 'Class',
  bdSectionLabel: 'Section',
  bdGroupLabel: 'Group',
  bdRollLabel: 'Roll No.',
  bdSessionLabel: 'Session/Year',
  bdMeritLabel: 'Merit Position',
  bdTotalMarksLabel: 'Total Marks Obtained:',
  bdWorkingDaysLabel: 'Working Days:',
  bdDaysPresentLabel: 'Days Present:',
  bdResultStatusLabel: 'Result Status:',
  bdPassedValueText: 'PASSED',
  bdFailedValueText: 'FAILED',
  bdRemarksLabel: "Class Teacher's Remarks:",
  bdPublishDateLabel: 'Date of Publication of Results:',
  bdHeadSealSuffix: '& Seal',
};

export const DEFAULT_BD_BOARD_GEOMETRY: Required<
  Omit<BdBoardGeometryConfig, 'columnWidths'>
> & {
  columnWidths: Required<BdBoardColumnWidths>;
} = {
  innerPaddingPx: 14,
  crestHeightPx: 48,
  badgeFontSizePx: 12,
  badgePaddingX: 14,
  badgePaddingY: 4,
  gradingScaleWidthPx: 230,
  gradingScaleFontSizePx: 8.5,
  gradingScaleCellPadY: 2,
  bioLeftColSpan: 7,
  bioLeftLabelWidthPx: 120,
  bioRightLabelWidthPx: 105,
  bioFontSizePx: 11,
  bioRowGapPx: 2,
  tableFontSizePx: 10,
  tableCellPadY: 4,
  tableCellPadX: 4,
  summaryFontSizePx: 10.5,
  summaryPadY: 8,
  remarksTopGapPx: 8,
  signatureTopGapPx: 32,
  signatureLineHeightPx: 36,
  signatureLineWidthPx: 140,
  columnWidths: {
    sl: 34,
    code: 44,
    subject: 0,
    full: 42,
    pass: 38,
    ct: 36,
    cq: 46,
    mcq: 38,
    prac: 38,
    convertedSubtotal: 44,
    total: 44,
    highest: 44,
    grade: 42,
    gp: 42,
    gpaWithoutFourth: 64,
    overallGpa: 46,
  },
};

const VALID_COLUMN_KEYS: MarksheetTableColumnKey[] = [
  'sl',
  'code',
  'subject',
  'full',
  'pass',
  'ct',
  'cq',
  'mcq',
  'prac',
  'convertedSubtotal',
  'components',
  'total',
  'highest',
  'gp',
  'grade',
];

export interface ResolvedMarksheetTemplate {
  orientation: 'portrait' | 'landscape';
  layoutPreset:
    | 'simple-table'
    | 'bd-academic-transcript'
    | 'nctb-classic'
    | 'modern-editorial'
    | 'cadet-official'
    | 'compact-fit'
    | 'bd-board-transcript'
    | 'bd-school-term'
    | 'custom-builder';
  bioLayoutStyle: 'grid-compact' | 'table-formal' | 'board-colon';
  headerLayout: 'centered' | 'left-crest' | 'split-banner';
  density: 'compact' | 'balanced' | 'spacious';
  pageMarginMm: number;
  fontScale: number;
  borderWidthPx: number;
  borderRadiusPx: number;
  sideBySideBioAndScale: boolean;
  autoFitSinglePage: boolean;
  sectionOrder: MarksheetSectionId[];
  tableColumnOrder: MarksheetTableColumnKey[];
  marksHeaderGroups: MarksTableGroupHeaderSchema[];
  useCustomBioMatrix: boolean;
  bioMatrixRows: BioTableRowSchema[];
  customTableBlocks: CustomTableBlockSchema[];
  borderStyle:
    | 'classic-double'
    | 'modern-clean'
    | 'official-seal'
    | 'ornate-guilloche'
    | 'diploma-crest'
    | 'corner-brackets'
    | 'none';
  accentColor: string;
  fontFamily: 'sans' | 'serif';
  headingFont: MarksheetFontId;
  bodyFont: MarksheetFontId;
  pageBackgroundUrl: string;
  pageBackgroundPublicId: string;
  pageBackgroundOpacity: number;
  watermarkLogoUrl: string;
  watermarkLogoPublicId: string;
  watermarkScalePercent: number;
  watermarkOpacity: number;
  watermarkBlendMode: 'behind' | 'multiply-overlay';
  boardTitle: string;
  headerSubtitle: string;
  boardUpazila: string;
  boardDistrict: string;
  boardSchoolCode: string;
  serialPrefix: string;
  publicationDate: string;
  defaultWorkingDays: number | undefined;
  showHeader: boolean;
  showStudentPhoto: boolean;
  showBanglaName: boolean;
  showFatherMother: boolean;
  showRollReg: boolean;
  showClassSectionGroup: boolean;
  showSystemId: boolean;
  showDateOfBirth: boolean;
  showGradingScale: boolean;
  showSlCol: boolean;
  showSubjectCode: boolean;
  showFullMarksCol: boolean;
  showPassMarksCol: boolean;
  showHighestMarksCol: boolean;
  showCombinedPaperDetails: boolean;
  combinedPaperDisplayMode: 'merged-total-gp' | 'individual-rows';
  showGradePointCol: boolean;
  separateFourthSubjectRow: boolean;
  showCoreGpaAndBonus: boolean;
  showMeritRank: boolean;
  showAttendanceConduct: boolean;
  showWorkingDaysBox: boolean;
  showDaysPresentBox: boolean;
  showQrVerification: boolean;
  labels: Required<MarksheetLabelsConfig>;
  labelStyles: Record<string, MarksheetLabelStyle>;
  customTextBlocks: MarksheetCustomTextBlock[];
  customFields: NonNullable<MarksheetTemplate['customFields']>;
  bdBoardGeometry: Required<Omit<BdBoardGeometryConfig, 'columnWidths'>> & {
    columnWidths: Required<BdBoardColumnWidths>;
  };
  activeCustomPresetId?: string;
  activeCustomPresetName?: string;
}

export function resolveMarksheetTemplate(
  template?: MarksheetTemplate
): ResolvedMarksheetTemplate {
  const incomingOrder = Array.isArray(template?.sectionOrder)
    ? template!.sectionOrder.filter((id): id is MarksheetSectionId =>
        DEFAULT_MARKSHEET_SECTION_ORDER.includes(id)
      )
    : [];
  const mergedOrder: MarksheetSectionId[] = [
    ...incomingOrder,
    ...DEFAULT_MARKSHEET_SECTION_ORDER.filter((id) => !incomingOrder.includes(id)),
  ];

  const incomingColOrder = Array.isArray(template?.tableColumnOrder)
    ? template!.tableColumnOrder.filter((col): col is MarksheetTableColumnKey =>
        VALID_COLUMN_KEYS.includes(col)
      )
    : [];

  const hasSplitComponents = incomingColOrder.some((k) =>
    k === 'ct' || k === 'cq' || k === 'mcq' || k === 'prac'
  );
  const baseDefaults = hasSplitComponents
    ? DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER.filter((k) => k !== 'components')
    : DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER;
  const mergedColOrder: MarksheetTableColumnKey[] =
    incomingColOrder.length > 0
      ? [
          ...incomingColOrder,
          ...baseDefaults.filter(
            (col) => !incomingColOrder.includes(col) && col !== 'components'
          ),
        ]
      : [...DEFAULT_MARKSHEET_TABLE_COLUMN_ORDER];

  const resolvedPreset = template?.layoutPreset || 'simple-table';
  const isSimpleDefault = resolvedPreset === 'simple-table';
  const isBdAcademic = resolvedPreset === 'bd-academic-transcript';

  const legacyFont = template?.fontFamily || (isBdAcademic ? 'serif' : 'sans');
  const defaultHeadingFont: MarksheetFontId =
    legacyFont === 'serif' ? 'lora' : 'jakarta';
  const defaultBodyFont: MarksheetFontId =
    legacyFont === 'serif' ? 'lora' : 'jakarta';

  return {
    orientation: template?.orientation === 'landscape' ? 'landscape' : 'portrait',
    layoutPreset: resolvedPreset,
    bioLayoutStyle:
      template?.bioLayoutStyle ||
      (isBdAcademic ? 'board-colon' : isSimpleDefault ? 'table-formal' : 'grid-compact'),
    headerLayout: template?.headerLayout || 'centered',
    density: template?.density || 'balanced',
    pageMarginMm:
      typeof template?.pageMarginMm === 'number'
        ? Math.min(20, Math.max(5, template.pageMarginMm))
        : isBdAcademic
        ? 7
        : isSimpleDefault
        ? 8
        : 9,
    fontScale:
      typeof template?.fontScale === 'number'
        ? Math.min(1.2, Math.max(0.8, template.fontScale))
        : isBdAcademic
        ? 0.94
        : isSimpleDefault
        ? 0.98
        : 1,
    borderWidthPx:
      typeof template?.borderWidthPx === 'number'
        ? Math.min(6, Math.max(0, template.borderWidthPx))
        : isBdAcademic
        ? 4
        : isSimpleDefault
        ? 1
        : 3,
    borderRadiusPx:
      typeof template?.borderRadiusPx === 'number'
        ? Math.min(24, Math.max(0, template.borderRadiusPx))
        : isBdAcademic || isSimpleDefault
        ? 2
        : 8,
    sideBySideBioAndScale: template?.sideBySideBioAndScale ?? (isSimpleDefault ? false : true),
    autoFitSinglePage: template?.autoFitSinglePage ?? true,
    sectionOrder: mergedOrder,
    tableColumnOrder: mergedColOrder,
    marksHeaderGroups: template?.marksHeaderGroups || [],
    useCustomBioMatrix: template?.useCustomBioMatrix ?? false,
    bioMatrixRows: template?.bioMatrixRows || [],
    customTableBlocks: template?.customTableBlocks || [],
    borderStyle:
      template?.borderStyle ||
      (isBdAcademic ? 'classic-double' : isSimpleDefault ? 'modern-clean' : 'classic-double'),
    accentColor:
      template?.accentColor ||
      (isBdAcademic ? '#1e3a5f' : isSimpleDefault ? '#1e293b' : '#9a3412'),
    fontFamily: legacyFont,
    headingFont: template?.headingFont || defaultHeadingFont,
    bodyFont: template?.bodyFont || defaultBodyFont,
    pageBackgroundUrl: template?.pageBackgroundUrl || '',
    pageBackgroundPublicId: template?.pageBackgroundPublicId || '',
    pageBackgroundOpacity:
      typeof template?.pageBackgroundOpacity === 'number'
        ? Math.min(1, Math.max(0.05, template.pageBackgroundOpacity))
        : 0.95,
    watermarkLogoUrl: template?.watermarkLogoUrl || '',
    watermarkLogoPublicId: template?.watermarkLogoPublicId || '',
    watermarkScalePercent:
      typeof template?.watermarkScalePercent === 'number'
        ? Math.min(120, Math.max(20, template.watermarkScalePercent))
        : 55,
    watermarkOpacity:
      typeof template?.watermarkOpacity === 'number'
        ? Math.min(0.35, Math.max(0.04, template.watermarkOpacity))
        : 0.1,
    watermarkBlendMode:
      template?.watermarkBlendMode === 'multiply-overlay' ? 'multiply-overlay' : 'behind',
    boardTitle: template?.boardTitle || '',
    headerSubtitle:
      template?.headerSubtitle ||
      (isBdAcademic ? 'ACADEMIC TRANSCRIPT' : 'Academic Transcript & Official Marksheet'),
    boardUpazila: template?.boardUpazila || '',
    boardDistrict: template?.boardDistrict || '',
    boardSchoolCode: template?.boardSchoolCode || '',
    serialPrefix: template?.serialPrefix || 'SCH',
    publicationDate: template?.publicationDate || '',
    defaultWorkingDays: template?.defaultWorkingDays,
    showHeader: template?.showHeader ?? true,
    showStudentPhoto: template?.showStudentPhoto ?? false,
    showBanglaName: template?.showBanglaName ?? true,
    showFatherMother: template?.showFatherMother ?? true,
    showRollReg: template?.showRollReg ?? true,
    showClassSectionGroup: template?.showClassSectionGroup ?? true,
    showSystemId: template?.showSystemId ?? true,
    showDateOfBirth: template?.showDateOfBirth ?? isBdAcademic,
    showGradingScale: template?.showGradingScale ?? true,
    showSlCol: template?.showSlCol ?? isBdAcademic,
    showSubjectCode: template?.showSubjectCode ?? true,
    showFullMarksCol: template?.showFullMarksCol ?? true,
    showPassMarksCol: template?.showPassMarksCol ?? false,
    showHighestMarksCol: template?.showHighestMarksCol ?? false,
    showCombinedPaperDetails: template?.showCombinedPaperDetails ?? true,
    combinedPaperDisplayMode: template?.combinedPaperDisplayMode || 'merged-total-gp',
    showGradePointCol: template?.showGradePointCol ?? true,
    separateFourthSubjectRow: template?.separateFourthSubjectRow ?? isBdAcademic,
    showCoreGpaAndBonus: template?.showCoreGpaAndBonus ?? true,
    showMeritRank: template?.showMeritRank ?? true,
    showAttendanceConduct: template?.showAttendanceConduct ?? true,
    showWorkingDaysBox: template?.showWorkingDaysBox ?? true,
    showDaysPresentBox: template?.showDaysPresentBox ?? true,
    showQrVerification: template?.showQrVerification ?? true,
    labels: {
      ...DEFAULT_MARKSHEET_LABELS,
      ...(template?.labels || {}),
    },
    labelStyles: template?.labelStyles || {},
    customTextBlocks: template?.customTextBlocks || [],
    customFields: template?.customFields || [],
    bdBoardGeometry: {
      ...DEFAULT_BD_BOARD_GEOMETRY,
      ...(template?.bdBoardGeometry || {}),
      columnWidths: {
        ...DEFAULT_BD_BOARD_GEOMETRY.columnWidths,
        ...(template?.bdBoardGeometry?.columnWidths || {}),
      },
    },
    activeCustomPresetId: template?.activeCustomPresetId,
    activeCustomPresetName: template?.activeCustomPresetName,
  };
}

interface FloatingBoxToolbarProps {
  fontFamily?: MarksheetFontId;
  fontSizePx?: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  supportsAlign?: boolean;
  isCustomBlock?: boolean;
  onChangeFontFamily: (font?: MarksheetFontId) => void;
  onChangeFontSize: (size: number) => void;
  onToggleBold: () => void;
  onToggleItalic: () => void;
  onChangeAlign?: (align: 'left' | 'center' | 'right') => void;
  onDeleteOrHide: () => void;
  onClose: () => void;
}

function FloatingBoxToolbar({
  fontFamily,
  fontSizePx,
  bold,
  italic,
  align,
  supportsAlign,
  isCustomBlock,
  onChangeFontFamily,
  onChangeFontSize,
  onToggleBold,
  onToggleItalic,
  onChangeAlign,
  onDeleteOrHide,
  onClose,
}: FloatingBoxToolbarProps) {
  const currentSize = fontSizePx || 12;

  return (
    <div
      data-ms-floating-toolbar="true"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="no-print studio-edit-indicator absolute bottom-full left-0 mb-1.5 z-50 bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 px-2 py-1 flex items-center gap-1 text-[11px] font-sans whitespace-nowrap"
    >
      <select
        value={fontFamily || ''}
        onChange={(e) =>
          onChangeFontFamily((e.target.value || undefined) as MarksheetFontId | undefined)
        }
        title="Box Font Family"
        className="bg-slate-800 text-white border border-slate-700 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold focus:outline-hidden max-w-[130px] cursor-pointer"
      >
        <option value="">Sheet Font</option>
        {MARKSHEET_FONT_OPTIONS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label.split(' (')[0]}
          </option>
        ))}
      </select>

      <div className="flex items-center bg-slate-800 border border-slate-700 rounded-lg overflow-hidden">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChangeFontSize(Math.max(8, currentSize - 1))}
          className="px-1 py-0.5 hover:bg-slate-700 cursor-pointer"
          title="Decrease font size"
        >
          <Minus className="w-3 h-3" />
        </button>
        <span className="px-1.5 font-mono text-[10px] font-bold tabular-nums min-w-[28px] text-center">
          {fontSizePx ? `${fontSizePx}px` : 'Auto'}
        </span>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChangeFontSize(Math.min(28, currentSize + 1))}
          className="px-1 py-0.5 hover:bg-slate-700 cursor-pointer"
          title="Increase font size"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleBold}
        className={`p-1 rounded-md cursor-pointer ${
          bold ? 'bg-amber-500 text-slate-950' : 'hover:bg-slate-800 text-slate-200'
        }`}
        title="Toggle Bold"
      >
        <Bold className="w-3 h-3" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleItalic}
        className={`p-1 rounded-md cursor-pointer ${
          italic ? 'bg-amber-500 text-slate-950' : 'hover:bg-slate-800 text-slate-200'
        }`}
        title="Toggle Italic"
      >
        <Italic className="w-3 h-3" />
      </button>

      {supportsAlign && onChangeAlign && (
        <div className="flex items-center border-l border-slate-700 pl-1 gap-0.5">
          {(
            [
              { val: 'left', Icon: AlignLeft },
              { val: 'center', Icon: AlignCenter },
              { val: 'right', Icon: AlignRight },
            ] as const
          ).map(({ val, Icon }) => (
            <button
              key={val}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChangeAlign(val)}
              className={`p-1 rounded-md cursor-pointer ${
                (align || 'left') === val
                  ? 'bg-amber-500 text-slate-950'
                  : 'hover:bg-slate-800 text-slate-200'
              }`}
              title={`Align ${val}`}
            >
              <Icon className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onDeleteOrHide}
        className="p-1 rounded-md hover:bg-red-600 text-red-300 hover:text-white border-l border-slate-700 pl-1.5 ml-0.5 cursor-pointer"
        title={isCustomBlock ? 'Delete custom block' : 'Hide this text box'}
      >
        {isCustomBlock ? <Trash2 className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClose}
        className="p-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
        title="Close toolbar"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}

interface InlineEditableProps {
  boxKey?: string;
  value: string;
  placeholder?: string;
  isEditMode?: boolean;
  multiline?: boolean;
  onCommit?: (next: string) => void;
  className?: string;
  style?: React.CSSProperties;
  labelStyle?: MarksheetLabelStyle;
  activeBoxId?: string | null;
  onActivateBox?: (boxId: string | null) => void;
  onUpdateLabelStyle?: (boxKey: string, patch: Partial<MarksheetLabelStyle>) => void;
}

function InlineEditable({
  boxKey,
  value,
  placeholder,
  isEditMode,
  multiline,
  onCommit,
  className = '',
  style,
  labelStyle,
  activeBoxId,
  onActivateBox,
  onUpdateLabelStyle,
}: InlineEditableProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (labelStyle?.hidden) {
    return null;
  }

  const boxId = boxKey ? `label:${boxKey}` : undefined;
  const isSelected = Boolean(isEditMode && boxId && activeBoxId === boxId);

  const mergedStyle: React.CSSProperties = {
    ...style,
    ...(labelStyle?.fontFamily
      ? { fontFamily: resolveMarksheetFontCss(labelStyle.fontFamily) }
      : {}),
    ...(labelStyle?.fontSizePx ? { fontSize: `${labelStyle.fontSizePx}px` } : {}),
    ...(labelStyle?.bold !== undefined
      ? { fontWeight: labelStyle.bold ? 700 : 400 }
      : {}),
    ...(labelStyle?.italic !== undefined
      ? { fontStyle: labelStyle.italic ? 'italic' : 'normal' }
      : {}),
  };

  if (!isEditMode || !onCommit) {
    return (
      <span className={className} style={mergedStyle}>
        {value || placeholder || ''}
      </span>
    );
  }

  const renderToolbar = () =>
    isSelected && boxKey && onUpdateLabelStyle ? (
      <FloatingBoxToolbar
        fontFamily={labelStyle?.fontFamily}
        fontSizePx={labelStyle?.fontSizePx}
        bold={labelStyle?.bold}
        italic={labelStyle?.italic}
        onChangeFontFamily={(font) => onUpdateLabelStyle(boxKey, { fontFamily: font })}
        onChangeFontSize={(size) => onUpdateLabelStyle(boxKey, { fontSizePx: size })}
        onToggleBold={() => onUpdateLabelStyle(boxKey, { bold: !labelStyle?.bold })}
        onToggleItalic={() =>
          onUpdateLabelStyle(boxKey, { italic: !labelStyle?.italic })
        }
        onDeleteOrHide={() => {
          onUpdateLabelStyle(boxKey, { hidden: true });
          onActivateBox?.(null);
        }}
        onClose={() => onActivateBox?.(null)}
      />
    ) : null;

  if (editing) {
    return (
      <span
        data-ms-editable-box={boxId}
        className="relative inline-block max-w-full align-baseline"
        onClick={(e) => e.stopPropagation()}
      >
        {renderToolbar()}
        {multiline ? (
          <textarea
            autoFocus
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              setEditing(false);
              onCommit(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setEditing(false);
                setDraft(value);
                onActivateBox?.(null);
              }
            }}
            style={mergedStyle}
            className="w-full min-w-[160px] px-1.5 py-0.5 rounded bg-amber-50 text-slate-900 border border-primary-container focus:outline-hidden leading-snug"
          />
        ) : (
          <input
            type="text"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              setEditing(false);
              onCommit(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setEditing(false);
                onCommit(draft);
              } else if (e.key === 'Escape') {
                setEditing(false);
                setDraft(value);
                onActivateBox?.(null);
              }
            }}
            style={mergedStyle}
            className="px-1.5 py-0.5 rounded bg-amber-50 text-slate-900 border border-primary-container focus:outline-hidden min-w-[70px] max-w-full"
          />
        )}
      </span>
    );
  }

  return (
    <span
      data-ms-editable-box={boxId}
      role="button"
      tabIndex={0}
      title="Click to edit text, font, size, or hide"
      onClick={(e) => {
        e.stopPropagation();
        if (boxId && onActivateBox) {
          onActivateBox(boxId);
        }
        setDraft(value);
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (boxId && onActivateBox) {
            onActivateBox(boxId);
          }
          setDraft(value);
          setEditing(true);
        }
      }}
      style={mergedStyle}
      className={`${className} relative inline-block cursor-text rounded px-0.5 -mx-0.5 border border-dashed transition-colors ${
        isSelected
          ? 'border-amber-500 bg-amber-50/80 ring-1 ring-amber-400/50'
          : 'border-transparent hover:border-amber-500/80 hover:bg-amber-50/60'
      }`}
    >
      {renderToolbar()}
      {value || <span className="opacity-50 italic">{placeholder || 'Click to edit'}</span>}
    </span>
  );
}

function BorderFrameDecorations({
  borderStyle,
  accentColor,
  borderRadiusPx,
}: {
  borderStyle: ResolvedMarksheetTemplate['borderStyle'];
  accentColor: string;
  borderRadiusPx: number;
}) {
  if (borderStyle === 'official-seal') {
    return (
      <div
        className="pointer-events-none absolute inset-1.5 border"
        style={{
          borderColor: `${accentColor}40`,
          borderRadius: `${Math.max(0, borderRadiusPx - 4)}px`,
        }}
      />
    );
  }

  if (borderStyle === 'ornate-guilloche') {
    return (
      <>
        <div
          className="pointer-events-none absolute inset-1.5 border"
          style={{
            borderColor: `${accentColor}45`,
            borderRadius: `${Math.max(0, borderRadiusPx - 4)}px`,
          }}
        />
        <div
          className="pointer-events-none absolute inset-2.5 border border-dashed"
          style={{
            borderColor: `${accentColor}30`,
            borderRadius: `${Math.max(0, borderRadiusPx - 6)}px`,
          }}
        />
        {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => {
          const pos =
            corner === 'tl'
              ? 'top-1 left-1'
              : corner === 'tr'
              ? 'top-1 right-1 -scale-x-100'
              : corner === 'bl'
              ? 'bottom-1 left-1 -scale-y-100'
              : 'bottom-1 right-1 -scale-x-100 -scale-y-100';
          return (
            <svg
              key={corner}
              viewBox="0 0 48 48"
              className={`pointer-events-none absolute w-9 h-9 ${pos}`}
              fill="none"
              style={{ color: accentColor }}
            >
              <path
                d="M4 40V14C4 8.477 8.477 4 14 4H40"
                stroke="currentColor"
                strokeWidth="2"
                strokeOpacity="0.8"
              />
              <path
                d="M10 34V16C10 12.686 12.686 10 16 10H34"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeOpacity="0.55"
              />
              <circle cx="10" cy="10" r="3.2" fill="currentColor" fillOpacity="0.75" />
            </svg>
          );
        })}
      </>
    );
  }

  if (borderStyle === 'diploma-crest') {
    return (
      <>
        <div
          className="pointer-events-none absolute inset-1 border-2"
          style={{
            borderColor: `${accentColor}35`,
            borderRadius: `${Math.max(0, borderRadiusPx - 3)}px`,
          }}
        />
        <div
          className="pointer-events-none absolute inset-2.5 border"
          style={{
            borderColor: `${accentColor}55`,
            borderRadius: `${Math.max(0, borderRadiusPx - 6)}px`,
          }}
        />
        {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => {
          const pos =
            corner === 'tl'
              ? 'top-1.5 left-1.5'
              : corner === 'tr'
              ? 'top-1.5 right-1.5'
              : corner === 'bl'
              ? 'bottom-1.5 left-1.5'
              : 'bottom-1.5 right-1.5';
          return (
            <div
              key={corner}
              className={`pointer-events-none absolute w-3.5 h-3.5 rounded-full border-2 bg-white ${pos}`}
              style={{ borderColor: accentColor }}
            >
              <div
                className="w-1.5 h-1.5 rounded-full m-auto mt-[2px]"
                style={{ backgroundColor: accentColor }}
              />
            </div>
          );
        })}
      </>
    );
  }

  if (borderStyle === 'corner-brackets') {
    return (
      <>
        {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => {
          const borderPos =
            corner === 'tl'
              ? 'top-0 left-0 border-t-[3px] border-l-[3px]'
              : corner === 'tr'
              ? 'top-0 right-0 border-t-[3px] border-r-[3px]'
              : corner === 'bl'
              ? 'bottom-0 left-0 border-b-[3px] border-l-[3px]'
              : 'bottom-0 right-0 border-b-[3px] border-r-[3px]';
          return (
            <div
              key={corner}
              className={`pointer-events-none absolute w-7 h-7 ${borderPos}`}
              style={{ borderColor: accentColor }}
            />
          );
        })}
      </>
    );
  }

  return null;
}

interface MarksheetDocumentProps {
  result: ExamResultRecord;
  exam?: Partial<Exam> | null;
  student?: Student | null;
  studentMetaOverride?: {
    avatarUrl?: string;
    banglaName?: string;
    dateOfBirth?: string;
  } | null;
  academicClasses?: AcademicClass[];
  cmsConfig: CMSConfig;
  qrCodeDataUrl?: string;
  templateOverride?: MarksheetTemplate;
  metaOverride?: StudentMarksheetMeta;
  bgUrlOverride?: string;
  stationeryModeOverride?: 'full-design' | 'pre-printed-overlay';
  signatoriesOverride?: Signatory[];
  subjectHighestMarksOverride?: Record<string, number>;
  sheetRef?: React.Ref<HTMLDivElement>;
  isInlineEditMode?: boolean;
  onUpdateLabel?: (key: keyof MarksheetLabelsConfig, value: string) => void;
  onUpdateLabelStyle?: (key: string, patch: Partial<MarksheetLabelStyle>) => void;
  onUpdateTemplateField?: (patch: Partial<MarksheetTemplate>) => void;
  onUpdateCustomBlock?: (blockId: string, content: string) => void;
  onUpdateCustomBlockStyle?: (
    blockId: string,
    patch: Partial<MarksheetCustomTextBlock>
  ) => void;
  onRemoveCustomBlock?: (blockId: string) => void;
}

export default function MarksheetDocument({
  result,
  exam,
  student,
  studentMetaOverride,
  academicClasses,
  cmsConfig,
  qrCodeDataUrl,
  templateOverride,
  metaOverride,
  bgUrlOverride,
  stationeryModeOverride,
  signatoriesOverride,
  subjectHighestMarksOverride,
  sheetRef,
  isInlineEditMode = false,
  onUpdateLabel,
  onUpdateLabelStyle,
  onUpdateTemplateField,
  onUpdateCustomBlock,
  onUpdateCustomBlockStyle,
  onRemoveCustomBlock,
}: MarksheetDocumentProps) {
  const [activeBoxId, setActiveBoxId] = useState<string | null>(null);
  const effectiveActiveBoxId = isInlineEditMode ? activeBoxId : null;

  useEffect(() => {
    registerGlobalMarksheetPrintCalibrator();
  }, []);

  useEffect(() => {
    if (!isInlineEditMode) {
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('[data-ms-floating-toolbar="true"]') ||
        target.closest('[data-ms-editable-box]')
      ) {
        return;
      }
      setActiveBoxId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isInlineEditMode]);

  const t = resolveMarksheetTemplate(templateOverride ?? exam?.marksheetTemplate);
  const L = t.labels;
  const isSimpleTable = t.layoutPreset === 'simple-table';
  const matchedClassObj = findAcademicClassForContext(
    academicClasses || [],
    result.className,
    exam?.academicYear || student?.batchCycle
  );
  const hasSectionAvailable = Boolean(
    result.sectionName &&
      result.sectionName !== 'Common' &&
      (!matchedClassObj || matchedClassObj.hasSections !== false)
  );
  const hasGroupAvailable = Boolean(
    result.group &&
      result.group !== 'General' &&
      (!matchedClassObj || matchedClassObj.hasGroups !== false)
  );
  const meta: StudentMarksheetMeta =
    metaOverride ?? exam?.studentMarksheetMeta?.[result.studentId] ?? {};

  const isLandscape = t.orientation === 'landscape';
  const headingFontCss = resolveMarksheetFontCss(t.headingFont, 'jakarta');
  const bodyFontCss = resolveMarksheetFontCss(t.bodyFont, 'jakarta');

  const stationeryMode =
    stationeryModeOverride ?? exam?.stationeryMode ?? 'full-design';

  // Split Image Layer Resolution with seamless legacy fallback
  const pageBgUrl = t.pageBackgroundUrl || '';
  const legacyBgUrl = bgUrlOverride ?? exam?.marksheetBgUrl ?? '';
  const watermarkLogoUrl =
    t.watermarkLogoUrl || (!pageBgUrl ? legacyBgUrl : '');

  const signatories = (signatoriesOverride ?? exam?.signatories ?? []).filter(
    (s) => s.enabled
  );

  const effectivePhotoUrl = student?.avatarUrl || studentMetaOverride?.avatarUrl || '';
  const effectiveBanglaName = student?.banglaName || studentMetaOverride?.banglaName || '';
  const effectiveDob = student?.dateOfBirth || studentMetaOverride?.dateOfBirth || '';

  const workingDays =
    meta.workingDays ?? t.defaultWorkingDays ?? result.attendanceTotalDays;
  const daysPresent = meta.daysPresent ?? result.attendancePresent;
  const attendancePct =
    workingDays && workingDays > 0 && typeof daysPresent === 'number'
      ? `${((daysPresent / workingDays) * 100).toFixed(1)}%`
      : null;

  const conductValue = meta.conduct || result.conductGrade || '';
  const promotionText =
    meta.promotionStatus ||
    (result.isPassed
      ? L.passedStatusText
      : `${L.failedStatusText} (${result.failedSubjectCodes.join(', ') || 'Core Subjects'})`);
  const teacherRemark =
    meta.teacherRemark ||
    result.teacherRemarks ||
    (result.isPassed ? L.defaultPassRemark : L.defaultFailRemark);

  const gridCustomFields = t.customFields.filter(
    (f) => f.placement === 'student-grid'
  );
  const footerCustomFields = t.customFields.filter(
    (f) => f.placement === 'footer-notes'
  );

  const densityPadding =
    t.density === 'compact' || isLandscape
      ? 'p-3 sm:p-3.5'
      : t.density === 'spacious'
      ? 'p-6 sm:p-7'
      : 'p-4 sm:p-5';
  const rowPy =
    t.density === 'compact' || isLandscape
      ? 'py-1'
      : t.density === 'spacious'
      ? 'py-2'
      : 'py-1.5';
  const sectionGap =
    t.density === 'compact' || isLandscape
      ? 'space-y-2'
      : t.density === 'spacious'
      ? 'space-y-4'
      : 'space-y-3';

  const frameDynamicStyle: React.CSSProperties =
    stationeryMode === 'pre-printed-overlay' ||
    t.borderStyle === 'none' ||
    t.borderStyle === 'corner-brackets' ||
    t.borderWidthPx === 0
      ? {}
      : {
          borderColor: `${t.accentColor}75`,
          borderWidth: `${t.borderWidthPx}px`,
          borderStyle:
            t.borderStyle === 'classic-double' ||
            t.borderStyle === 'ornate-guilloche'
              ? 'double'
              : 'solid',
          borderRadius: `${t.borderRadiusPx}px`,
        };

  const showTopHeader = stationeryMode === 'full-design' && t.showHeader;

  const hasExplicitOrder = result.subjects.some((s) => typeof s.order === 'number');
  const displaySubjects = hasExplicitOrder
    ? [...result.subjects].sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
    : result.subjects;

  const ctActive = displaySubjects.some((s) =>
    typeof s.ctEnabled === 'boolean'
      ? s.ctEnabled
      : Boolean(exam?.enableCT) || typeof s.ct === 'number'
  );
  const showCqCol = displaySubjects.some((s) =>
    typeof s.cqEnabled === 'boolean' ? s.cqEnabled : true
  );
  const showMcqCol = displaySubjects.some((s) =>
    typeof s.mcqEnabled === 'boolean' ? s.mcqEnabled : true
  );
  const showPracCol = displaySubjects.some((s) =>
    typeof s.practicalEnabled === 'boolean' ? s.practicalEnabled : true
  );
  const classToggleShowConv = Boolean(
    exam?.classShowConvertedSubtotal && exam.classShowConvertedSubtotal[result.className]
  );
  const hasWrittenConversionInResult = displaySubjects.some(
    (s) => Boolean(s.writtenConversionActive) || (s.combinedPapers || []).some((p) => Boolean(p.writtenConversionActive))
  );
  const showConvertedSubtotalCol = classToggleShowConv && hasWrittenConversionInResult;
  const convertedSubtotalHeaderLabel = (() => {
    if (L.convertedSubtotalColLabel && L.convertedSubtotalColLabel !== 'Conv.') {
      return L.convertedSubtotalColLabel;
    }
    const labels = Array.from(
      new Set(
        displaySubjects
          .flatMap((s) => [
            s.writtenConversionLabel,
            ...(s.combinedPapers || []).map((p) => p.writtenConversionLabel),
          ])
          .filter(Boolean) as string[]
      )
    );
    return labels.length === 1 ? `Sub (${labels[0]})` : L.convertedSubtotalColLabel || 'Conv.';
  })();

  const customHeadersMap = new Map<string, string>();
  for (const sub of displaySubjects) {
    for (const ch of sub.customComponents || []) {
      const norm = ch.label.trim().toLowerCase();
      if (norm && !customHeadersMap.has(norm)) {
        customHeadersMap.set(norm, ch.label.trim());
      }
    }
  }
  const customColumns = Array.from(customHeadersMap.entries()).map(([key, label]) => ({
    key,
    label,
  }));

  const getCustomFieldValue = (fieldId: string, defaultValue?: string) => {
    const val = meta.customValues?.[fieldId];
    if (val && val.trim()) return val;
    return defaultValue?.trim() || '—';
  };

  const isMarksOnly = result.gradingMode === 'marks-only';

  const mailMergeContext = buildMailMergeContext({
    cmsConfig,
    student,
    exam,
    result,
    marksheetMeta: meta,
    activeYear: exam?.academicYear || result.academicYear,
  });

  const interpolateBlockTokens = (raw: string): string => {
    const preMerged = resolveMailMergeText(raw, {
      ...mailMergeContext,
      '{{schoolName}}': L.schoolNameOverride || cmsConfig.schoolName || '',
      '#school_name': L.schoolNameOverride || cmsConfig.schoolName || '',
    });
    return preMerged;
  };

  const editableBindings = (boxKey: string) => ({
    boxKey,
    labelStyle: t.labelStyles[boxKey],
    activeBoxId: effectiveActiveBoxId,
    onActivateBox: setActiveBoxId,
    onUpdateLabelStyle,
  });

  const renderTextBlocksForPlacement = (
    placement: MarksheetCustomTextBlock['placement']
  ) => {
    const blocks = t.customTextBlocks.filter((b) => b.placement === placement);
    const customTables = (t.customTableBlocks || []).filter(
      (tbl) => tbl.placement === placement && tbl.rows.length > 0
    );
    if (blocks.length === 0 && customTables.length === 0) return null;
    return (
      <div className="space-y-1.5 relative">
        <CustomTableBlockRenderer
          blocks={t.customTableBlocks || []}
          placement={placement}
          mergeContext={mailMergeContext}
          accentColor={t.accentColor}
        />
        {blocks.map((block) => {
          const blockBoxId = `block:${block.id}`;
          const isSelected = Boolean(isInlineEditMode && effectiveActiveBoxId === blockBoxId);
          const alignClass =
            block.align === 'center'
              ? 'text-center'
              : block.align === 'right'
              ? 'text-right'
              : 'text-left';
          const resolvedContent = isInlineEditMode
            ? block.content
            : interpolateBlockTokens(block.content);
          return (
            <div
              key={block.id}
              data-ms-editable-box={blockBoxId}
              onClick={(e) => {
                if (!isInlineEditMode) return;
                e.stopPropagation();
                setActiveBoxId(blockBoxId);
              }}
              className={`relative ${alignClass} ${
                block.bordered
                  ? 'p-2 rounded-lg bg-slate-50/85 border border-slate-200'
                  : 'px-1 py-0.5'
              } ${block.bold ? 'font-bold' : ''} ${block.italic ? 'italic' : ''} ${
                isInlineEditMode
                  ? isSelected
                    ? 'ring-1 ring-amber-500 border-amber-500 border border-dashed'
                    : 'hover:ring-1 hover:ring-amber-400/70'
                  : ''
              }`}
              style={{
                fontSize: `${block.fontSizePx || 11}px`,
                ...(block.fontFamily
                  ? { fontFamily: resolveMarksheetFontCss(block.fontFamily) }
                  : {}),
              }}
            >
              {isSelected && (
                <FloatingBoxToolbar
                  fontFamily={block.fontFamily}
                  fontSizePx={block.fontSizePx || 11}
                  bold={block.bold}
                  italic={block.italic}
                  align={block.align || 'left'}
                  supportsAlign
                  isCustomBlock
                  onChangeFontFamily={(font) =>
                    onUpdateCustomBlockStyle?.(block.id, { fontFamily: font })
                  }
                  onChangeFontSize={(size) =>
                    onUpdateCustomBlockStyle?.(block.id, { fontSizePx: size })
                  }
                  onToggleBold={() =>
                    onUpdateCustomBlockStyle?.(block.id, { bold: !block.bold })
                  }
                  onToggleItalic={() =>
                    onUpdateCustomBlockStyle?.(block.id, { italic: !block.italic })
                  }
                  onChangeAlign={(align) =>
                    onUpdateCustomBlockStyle?.(block.id, { align })
                  }
                  onDeleteOrHide={() => {
                    onRemoveCustomBlock?.(block.id);
                    setActiveBoxId(null);
                  }}
                  onClose={() => setActiveBoxId(null)}
                />
              )}
              {block.title && (
                <div className="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-0.5">
                  {block.title}
                </div>
              )}
              <InlineEditable
                value={resolvedContent}
                placeholder="Enter custom block content..."
                isEditMode={isInlineEditMode}
                multiline
                onCommit={
                  onUpdateCustomBlock
                    ? (next) => onUpdateCustomBlock(block.id, next)
                    : undefined
                }
                className="text-slate-800 whitespace-pre-line block"
              />
            </div>
          );
        })}
      </div>
    );
  };

  const resolvedSchoolName = (L.schoolNameOverride || cmsConfig.schoolName).toUpperCase();
  const defaultMetaLine = [
    cmsConfig.address,
    cmsConfig.eiin || '',
    cmsConfig.boardCode || '',
  ]
    .filter(Boolean)
    .join(' • ');
  const resolvedSchoolMeta = L.schoolMetaOverride || defaultMetaLine;
  const resolvedExamTitle =
    L.examTitleOverride ||
    `${exam?.title || result.examTitle} (${exam?.academicYear || result.academicYear})`;

  const renderHeaderSection = () => {
    if (!showTopHeader) return null;

    if (t.headerLayout === 'left-crest') {
      return (
        <div
          key="header"
          className={`${isLandscape ? 'pb-2' : 'pb-3'} border-b-2 relative flex items-center gap-4 text-left`}
          style={{ borderColor: `${t.accentColor}55` }}
        >
          {cmsConfig.crestUrl && (
            <img
              src={cmsConfig.crestUrl}
              alt={cmsConfig.schoolName}
              className={`${isLandscape ? 'h-11' : 'h-14'} w-auto object-contain shrink-0`}
              referrerPolicy="no-referrer"
            />
          )}
          <div className="flex-1 min-w-0">
            {(t.boardTitle || isInlineEditMode) && !t.labelStyles.boardTitle?.hidden && (
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-500 block">
                <InlineEditable
                  {...editableBindings('boardTitle')}
                  value={t.boardTitle}
                  placeholder="Optional Education Board Title"
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateTemplateField?.({ boardTitle: v })}
                />
              </span>
            )}
            <h1
              className={`${
                isLandscape ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
              } font-extrabold tracking-tight leading-tight`}
              style={{ color: t.accentColor, fontFamily: headingFontCss }}
            >
              <InlineEditable
                {...editableBindings('schoolNameOverride')}
                value={resolvedSchoolName}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('schoolNameOverride', v)}
              />
            </h1>
            <p className="text-[11px] text-slate-600 font-mono mt-0.5">
              <InlineEditable
                {...editableBindings('schoolMetaOverride')}
                value={resolvedSchoolMeta}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('schoolMetaOverride', v)}
              />
            </p>
          </div>
          <div className="text-right shrink-0 space-y-1">
            {!t.labelStyles.headerSubtitle?.hidden && (
              <div
                className="px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider text-white inline-flex items-center gap-1"
                style={{ backgroundColor: t.accentColor, fontFamily: headingFontCss }}
              >
                <Award className="w-3 h-3 shrink-0" />
                <InlineEditable
                  {...editableBindings('headerSubtitle')}
                  value={t.headerSubtitle}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateTemplateField?.({ headerSubtitle: v })}
                />
              </div>
            )}
            <span className="text-[11px] font-semibold text-slate-800 block">
              <InlineEditable
                {...editableBindings('examTitleOverride')}
                value={resolvedExamTitle}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('examTitleOverride', v)}
              />
            </span>
          </div>
        </div>
      );
    }

    if (t.headerLayout === 'split-banner') {
      return (
        <div key="header" className="relative space-y-2">
          <div
            className={`rounded-lg px-4 ${
              isLandscape ? 'py-2' : 'py-3'
            } text-white flex items-center justify-between gap-4`}
            style={{ backgroundColor: t.accentColor }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {cmsConfig.crestUrl && (
                <img
                  src={cmsConfig.crestUrl}
                  alt={cmsConfig.schoolName}
                  className={`${
                    isLandscape ? 'h-10' : 'h-12'
                  } w-auto object-contain bg-white/95 rounded-md p-1 shrink-0`}
                  referrerPolicy="no-referrer"
                />
              )}
              <div className="min-w-0">
                {(t.boardTitle || isInlineEditMode) && !t.labelStyles.boardTitle?.hidden && (
                  <div className="text-[9px] uppercase tracking-[0.18em] text-white/80 font-semibold">
                    <InlineEditable
                      {...editableBindings('boardTitle')}
                      value={t.boardTitle}
                      placeholder="Optional Board Line"
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateTemplateField?.({ boardTitle: v })}
                    />
                  </div>
                )}
                <h1
                  className={`${
                    isLandscape ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-extrabold tracking-tight leading-tight`}
                  style={{ fontFamily: headingFontCss }}
                >
                  <InlineEditable
                    {...editableBindings('schoolNameOverride')}
                    value={resolvedSchoolName}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('schoolNameOverride', v)}
                  />
                </h1>
                <p className="text-[10px] text-white/85 font-mono truncate">
                  <InlineEditable
                    {...editableBindings('schoolMetaOverride')}
                    value={resolvedSchoolMeta}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('schoolMetaOverride', v)}
                  />
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              {!t.labelStyles.headerSubtitle?.hidden && (
                <div
                  className="text-[11px] font-bold uppercase tracking-wider text-white"
                  style={{ fontFamily: headingFontCss }}
                >
                  <InlineEditable
                    {...editableBindings('headerSubtitle')}
                    value={t.headerSubtitle}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateTemplateField?.({ headerSubtitle: v })}
                  />
                </div>
              )}
              <div className="text-xs font-semibold text-white/90 mt-0.5">
                <InlineEditable
                  {...editableBindings('examTitleOverride')}
                  value={resolvedExamTitle}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('examTitleOverride', v)}
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Default Centered Institutional Header (compact horizontal variant in Landscape)
    if (isLandscape) {
      return (
        <div
          key="header"
          className="flex items-center justify-between gap-4 pb-2 border-b-2 relative"
          style={{ borderColor: `${t.accentColor}55` }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {cmsConfig.crestUrl && (
              <img
                src={cmsConfig.crestUrl}
                alt={cmsConfig.schoolName}
                className="h-12 w-auto object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
            )}
            <div className="min-w-0">
              {(t.boardTitle || isInlineEditMode) && !t.labelStyles.boardTitle?.hidden && (
                <span className="text-[9px] font-bold tracking-[0.16em] uppercase text-slate-500 block">
                  <InlineEditable
                    {...editableBindings('boardTitle')}
                    value={t.boardTitle}
                    placeholder="Optional Education Board / Trust Line"
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateTemplateField?.({ boardTitle: v })}
                  />
                </span>
              )}
              <h1
                className="text-lg sm:text-xl font-extrabold tracking-tight leading-tight"
                style={{ color: t.accentColor, fontFamily: headingFontCss }}
              >
                <InlineEditable
                  {...editableBindings('schoolNameOverride')}
                  value={resolvedSchoolName}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('schoolNameOverride', v)}
                />
              </h1>
              <p className="text-[10px] text-slate-600 font-mono">
                <InlineEditable
                  {...editableBindings('schoolMetaOverride')}
                  value={resolvedSchoolMeta}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('schoolMetaOverride', v)}
                />
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            {!t.labelStyles.headerSubtitle?.hidden && (
              <div
                className="px-3.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider text-white inline-flex items-center gap-1.5"
                style={{ backgroundColor: t.accentColor, fontFamily: headingFontCss }}
              >
                <Award className="w-3.5 h-3.5 shrink-0" />
                <InlineEditable
                  {...editableBindings('headerSubtitle')}
                  value={t.headerSubtitle}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateTemplateField?.({ headerSubtitle: v })}
                />
              </div>
            )}
            <span className="text-xs font-semibold text-slate-800 mt-1 block">
              <InlineEditable
                {...editableBindings('examTitleOverride')}
                value={resolvedExamTitle}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('examTitleOverride', v)}
              />
            </span>
          </div>
        </div>
      );
    }

    return (
      <div
        key="header"
        className="flex flex-col items-center text-center pb-3 border-b-2 relative"
        style={{ borderColor: `${t.accentColor}55` }}
      >
        {cmsConfig.crestUrl && (
          <img
            src={cmsConfig.crestUrl}
            alt={cmsConfig.schoolName}
            className="h-12 w-auto object-contain mb-1"
            referrerPolicy="no-referrer"
          />
        )}
        {(t.boardTitle || isInlineEditMode) && !t.labelStyles.boardTitle?.hidden && (
          <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-slate-500 mb-0.5">
            <InlineEditable
              {...editableBindings('boardTitle')}
              value={t.boardTitle}
              placeholder="Optional Education Board / Trust Line"
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateTemplateField?.({ boardTitle: v })}
            />
          </span>
        )}
        <h1
          className="text-xl sm:text-2xl font-extrabold tracking-tight"
          style={{ color: t.accentColor, fontFamily: headingFontCss }}
        >
          <InlineEditable
            {...editableBindings('schoolNameOverride')}
            value={resolvedSchoolName}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('schoolNameOverride', v)}
          />
        </h1>
        <p className="text-[11px] text-slate-600 font-mono mt-0.5">
          <InlineEditable
            {...editableBindings('schoolMetaOverride')}
            value={resolvedSchoolMeta}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('schoolMetaOverride', v)}
          />
        </p>
        {!t.labelStyles.headerSubtitle?.hidden && (
          <div
            className="mt-2 px-4 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider text-white inline-flex items-center gap-1.5"
            style={{ backgroundColor: t.accentColor, fontFamily: headingFontCss }}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <InlineEditable
              {...editableBindings('headerSubtitle')}
              value={t.headerSubtitle}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateTemplateField?.({ headerSubtitle: v })}
            />
          </div>
        )}
        <span className="text-xs font-semibold text-slate-800 mt-1.5">
          <InlineEditable
            {...editableBindings('examTitleOverride')}
            value={resolvedExamTitle}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('examTitleOverride', v)}
          />
        </span>
      </div>
    );
  };

  const resolvedHighestMarksMap: Record<string, number> =
    subjectHighestMarksOverride ??
    computeSubjectHighestMarksMap(
      (exam?.savedTabulation?.records || []).filter(
        (r) => !result.className || r.className === result.className
      )
    );

  const renderCandidateBioCard = (fullWidth = false) => {
    const colSpanClass = fullWidth
      ? 'w-full'
      : t.showGradingScale && t.sideBySideBioAndScale
      ? 'sm:col-span-8'
      : 'w-full';

    if (t.useCustomBioMatrix && t.bioMatrixRows.length > 0) {
      const maxSlots = Math.max(
        1,
        ...t.bioMatrixRows.map((row) =>
          row.cells.reduce((sum, cell) => sum + Math.max(1, cell.colSpan || 1), 0)
        )
      );

      if (t.bioLayoutStyle === 'board-colon') {
        return (
          <div className={`${colSpanClass} py-1 text-[11px]`}>
            <div className="space-y-1">
              {t.bioMatrixRows.map((row) => (
                <div
                  key={row.id}
                  className="grid gap-x-6 gap-y-0.5"
                  style={{
                    gridTemplateColumns: `repeat(${maxSlots}, minmax(0, 1fr))`,
                  }}
                >
                  {row.cells.map((cell) => {
                    const span = Math.max(1, cell.colSpan || 1);
                    const val = resolveMailMergeText(cell.valueTemplate, mailMergeContext);
                    return (
                      <div
                        key={cell.id}
                        style={{ gridColumn: `span ${span} / span ${span}` }}
                        className="flex items-baseline gap-1.5"
                      >
                        <span className="font-bold text-slate-900 min-w-[115px] shrink-0">
                          {cell.label}
                        </span>
                        <span className="font-bold text-slate-700">:</span>
                        <span
                          className={`${
                            cell.bold ? 'font-bold text-slate-950' : 'font-medium text-slate-900'
                          } truncate`}
                        >
                          {val || '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      }

      return (
        <div
          className={`${colSpanClass} border border-slate-400 bg-transparent overflow-hidden flex items-stretch`}
        >
          <table className="w-full text-left border-collapse text-[11px]">
            <tbody className="divide-y divide-slate-300">
              {t.bioMatrixRows.map((row) => {
                const usedSlots = row.cells.reduce(
                  (sum, cell) => sum + Math.max(1, cell.colSpan || 1),
                  0
                );
                return (
                  <tr key={row.id}>
                    {row.cells.map((cell, cIdx) => {
                      const span = Math.max(1, cell.colSpan || 1);
                      const val = resolveMailMergeText(cell.valueTemplate, mailMergeContext);
                      const isLast = cIdx === row.cells.length - 1;
                      const extraTdCols =
                        isLast && usedSlots < maxSlots ? (maxSlots - usedSlots) * 2 : 0;
                      const valueColSpan = span * 2 - 1 + extraTdCols;
                      return (
                        <React.Fragment key={cell.id}>
                          <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                            {cell.label}:
                          </th>
                          <td
                            colSpan={Math.max(1, valueColSpan)}
                            className={`py-1.5 px-2.5 border-r last:border-r-0 border-slate-300 ${
                              cell.bold ? 'font-bold text-slate-950' : 'font-medium text-slate-900'
                            } ${
                              cell.align === 'center'
                                ? 'text-center'
                                : cell.align === 'right'
                                ? 'text-right'
                                : 'text-left'
                            }`}
                          >
                            {val || '—'}
                          </td>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {t.showStudentPhoto && (
            <div
              className={`${
                isLandscape ? 'w-20' : 'w-24'
              } border-l border-slate-300 bg-slate-50 shrink-0 flex items-center justify-center p-1.5`}
            >
              {effectivePhotoUrl ? (
                <img
                  src={effectivePhotoUrl}
                  alt={result.studentName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full max-h-28 object-cover border border-slate-300"
                />
              ) : (
                <span className="text-[10px] font-bold text-slate-400 text-center px-1">
                  Photo
                </span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (isSimpleTable) {
      return (
        <div
          className={`${colSpanClass} border border-slate-400 bg-transparent overflow-hidden flex items-stretch`}
        >
          <table className="w-full text-left border-collapse text-[11px]">
            <tbody className="divide-y divide-slate-300">
              <tr>
                <th className="py-1.5 px-2.5 bg-slate-50/55 border-r border-slate-300 font-semibold text-slate-700 w-[20%] whitespace-nowrap">
                  <InlineEditable
                    {...editableBindings('candidateNameLabel')}
                    value={L.candidateNameLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('candidateNameLabel', v)}
                  />
                  :
                </th>
                <td
                  colSpan={3}
                  className="py-1.5 px-2.5 font-bold text-slate-950"
                  style={{ fontFamily: headingFontCss }}
                >
                  <span>{result.studentName}</span>
                  {t.showBanglaName && effectiveBanglaName && (
                    <span className="ml-1.5 text-[10px] font-normal text-slate-600">
                      ({effectiveBanglaName})
                    </span>
                  )}
                </td>
              </tr>

              {t.showFatherMother && (
                <tr>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 w-[20%] whitespace-nowrap">
                    <InlineEditable
                      {...editableBindings('fatherNameLabel')}
                      value={L.fatherNameLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('fatherNameLabel', v)}
                    />
                    :
                  </th>
                  <td className="py-1.5 px-2.5 border-r border-slate-300 text-slate-900 font-medium w-[30%]">
                    {result.fatherName || '—'}
                  </td>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 w-[20%] whitespace-nowrap">
                    <InlineEditable
                      {...editableBindings('motherNameLabel')}
                      value={L.motherNameLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('motherNameLabel', v)}
                    />
                    :
                  </th>
                  <td className="py-1.5 px-2.5 text-slate-900 font-medium w-[30%]">
                    {result.motherName || '—'}
                  </td>
                </tr>
              )}

              <tr>
                <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                  <InlineEditable
                    {...editableBindings('classLabel')}
                    value={L.classLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('classLabel', v)}
                  />
                  :
                </th>
                <td className="py-1.5 px-2.5 border-r border-slate-300 font-semibold text-slate-950">
                  {result.className}
                </td>
                <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                  <InlineEditable
                    {...editableBindings('rollLabel')}
                    value={L.rollLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('rollLabel', v)}
                  />
                  :
                </th>
                <td className="py-1.5 px-2.5 font-mono font-bold tabular-nums text-slate-950">
                  {result.rollNumber}
                  {t.showRollReg && result.registrationNumber && (
                    <span className="ml-2 text-[10px] font-normal text-slate-500">
                      (Reg: {result.registrationNumber})
                    </span>
                  )}
                </td>
              </tr>

              {t.showClassSectionGroup && hasSectionAvailable && hasGroupAvailable && (
                <tr>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                    <InlineEditable
                      {...editableBindings('sectionLabel')}
                      value={L.sectionLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('sectionLabel', v)}
                    />
                    :
                  </th>
                  <td className="py-1.5 px-2.5 border-r border-slate-300 font-semibold text-slate-950">
                    {result.sectionName}
                  </td>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                    <InlineEditable
                      {...editableBindings('groupLabel')}
                      value={L.groupLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('groupLabel', v)}
                    />
                    :
                  </th>
                  <td className="py-1.5 px-2.5 font-semibold text-slate-950">
                    {result.group}
                  </td>
                </tr>
              )}

              {t.showClassSectionGroup && hasSectionAvailable && !hasGroupAvailable && (
                <tr>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                    <InlineEditable
                      {...editableBindings('sectionLabel')}
                      value={L.sectionLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('sectionLabel', v)}
                    />
                    :
                  </th>
                  <td
                    colSpan={t.showSystemId ? 1 : 3}
                    className="py-1.5 px-2.5 border-r border-slate-300 font-semibold text-slate-950"
                  >
                    {result.sectionName}
                  </td>
                  {t.showSystemId && (
                    <>
                      <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                        <InlineEditable
                          {...editableBindings('studentIdLabel')}
                          value={L.studentIdLabel}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('studentIdLabel', v)}
                        />
                        :
                      </th>
                      <td className="py-1.5 px-2.5 font-mono font-semibold tabular-nums text-slate-950">
                        {result.systemId}
                      </td>
                    </>
                  )}
                </tr>
              )}

              {t.showClassSectionGroup && !hasSectionAvailable && hasGroupAvailable && (
                <tr>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                    <InlineEditable
                      {...editableBindings('groupLabel')}
                      value={L.groupLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('groupLabel', v)}
                    />
                    :
                  </th>
                  <td
                    colSpan={t.showSystemId ? 1 : 3}
                    className="py-1.5 px-2.5 border-r border-slate-300 font-semibold text-slate-950"
                  >
                    {result.group}
                  </td>
                  {t.showSystemId && (
                    <>
                      <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                        <InlineEditable
                          {...editableBindings('studentIdLabel')}
                          value={L.studentIdLabel}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('studentIdLabel', v)}
                        />
                        :
                      </th>
                      <td className="py-1.5 px-2.5 font-mono font-semibold tabular-nums text-slate-950">
                        {result.systemId}
                      </td>
                    </>
                  )}
                </tr>
              )}

              {(((!t.showClassSectionGroup || (!hasSectionAvailable && !hasGroupAvailable)) &&
                t.showSystemId) ||
                (t.showClassSectionGroup && hasSectionAvailable && hasGroupAvailable && t.showSystemId) ||
                t.showDateOfBirth) &&
                !(t.showClassSectionGroup && (hasSectionAvailable !== hasGroupAvailable) && t.showSystemId && !t.showDateOfBirth) && (
                <tr>
                  {((!t.showClassSectionGroup ||
                    (!hasSectionAvailable && !hasGroupAvailable) ||
                    (hasSectionAvailable && hasGroupAvailable)) &&
                    t.showSystemId) ? (
                    <>
                      <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                        <InlineEditable
                          {...editableBindings('studentIdLabel')}
                          value={L.studentIdLabel}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('studentIdLabel', v)}
                        />
                        :
                      </th>
                      <td
                        colSpan={t.showDateOfBirth ? 1 : 3}
                        className="py-1.5 px-2.5 border-r border-slate-300 font-mono font-semibold tabular-nums text-slate-950"
                      >
                        {result.systemId}
                      </td>
                      {t.showDateOfBirth && (
                        <>
                          <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                            <InlineEditable
                              {...editableBindings('dobLabel')}
                              value={L.dobLabel}
                              isEditMode={isInlineEditMode}
                              onCommit={(v) => onUpdateLabel?.('dobLabel', v)}
                            />
                            :
                          </th>
                          <td className="py-1.5 px-2.5 font-mono font-semibold tabular-nums text-slate-950">
                            {formatDateDDMMYYYY(effectiveDob)}
                          </td>
                        </>
                      )}
                    </>
                  ) : t.showDateOfBirth ? (
                    <>
                      <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700 whitespace-nowrap">
                        <InlineEditable
                          {...editableBindings('dobLabel')}
                          value={L.dobLabel}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('dobLabel', v)}
                        />
                        :
                      </th>
                      <td colSpan={3} className="py-1.5 px-2.5 font-mono font-semibold tabular-nums text-slate-950">
                        {formatDateDDMMYYYY(effectiveDob)}
                      </td>
                    </>
                  ) : null}
                </tr>
              )}

              {gridCustomFields.map((field) => (
                <tr key={field.id}>
                  <th className="py-1.5 px-2.5 bg-slate-50 border-r border-slate-300 font-semibold text-slate-700">
                    {field.label}:
                  </th>
                  <td colSpan={3} className="py-1.5 px-2.5 font-semibold text-slate-950">
                    {getCustomFieldValue(field.id, field.defaultValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {t.showStudentPhoto && (
            <div
              className={`${
                isLandscape ? 'w-20' : 'w-24'
              } border-l border-slate-300 bg-slate-50 shrink-0 flex items-center justify-center p-1.5`}
            >
              {effectivePhotoUrl ? (
                <img
                  src={effectivePhotoUrl}
                  alt={result.studentName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full max-h-28 object-cover border border-slate-300"
                />
              ) : (
                <span className="text-[10px] font-bold text-slate-400 text-center px-1">
                  Photo
                </span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (t.bioLayoutStyle === 'table-formal') {
      return (
        <div
          className={`${colSpanClass} border border-slate-300 bg-transparent rounded-sm overflow-hidden flex items-stretch`}
        >
          {t.showStudentPhoto && (
            <div
              className={`${
                isLandscape ? 'w-16' : 'w-20'
              } border-r border-slate-300 bg-slate-50/55 shrink-0 flex items-center justify-center p-1`}
            >
              {effectivePhotoUrl ? (
                <img
                  src={effectivePhotoUrl}
                  alt={result.studentName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full max-h-24 object-cover border border-slate-300"
                />
              ) : (
                <span className="text-[10px] font-bold text-slate-400 text-center px-1">
                  Photo
                </span>
              )}
            </div>
          )}
          <table className="w-full text-left border-collapse text-[11px]">
            <tbody className="divide-y divide-slate-200">
              <tr>
                <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600 w-[22%]">
                  <InlineEditable
                    {...editableBindings('candidateNameLabel')}
                    value={L.candidateNameLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('candidateNameLabel', v)}
                  />
                </th>
                <td
                  colSpan={t.showRollReg ? 1 : 3}
                  className="py-1 px-2 border-r border-slate-200 font-bold text-slate-900"
                  style={{ fontFamily: headingFontCss }}
                >
                  <span>{result.studentName}</span>
                  {t.showBanglaName && effectiveBanglaName && (
                    <span className="ml-1.5 text-[10px] font-normal text-slate-600">
                      ({effectiveBanglaName})
                    </span>
                  )}
                </td>
                {t.showRollReg && (
                  <>
                    <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600 w-[20%]">
                      <InlineEditable
                        {...editableBindings('rollRegLabel')}
                        value={L.rollRegLabel}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('rollRegLabel', v)}
                      />
                    </th>
                    <td className="py-1 px-2 font-mono font-bold tabular-nums text-slate-900">
                      <span style={{ color: t.accentColor }}>
                        <InlineEditable
                          {...editableBindings('rollPrefix')}
                          value={L.rollPrefix}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('rollPrefix', v)}
                        />
                        {result.rollNumber}
                      </span>
                      <span className="ml-1.5 text-[10px] font-normal text-slate-600">
                        (<InlineEditable
                          {...editableBindings('regPrefix')}
                          value={L.regPrefix}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('regPrefix', v)}
                        />{' '}
                        {result.registrationNumber || '—'})
                      </span>
                    </td>
                  </>
                )}
              </tr>

              {t.showFatherMother && (
                <tr>
                  <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                    <InlineEditable
                      {...editableBindings('fatherNameLabel')}
                      value={L.fatherNameLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('fatherNameLabel', v)}
                    />
                  </th>
                  <td className="py-1 px-2 border-r border-slate-200 text-slate-800 font-medium">
                    {result.fatherName || '—'}
                  </td>
                  <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                    <InlineEditable
                      {...editableBindings('motherNameLabel')}
                      value={L.motherNameLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('motherNameLabel', v)}
                    />
                  </th>
                  <td className="py-1 px-2 text-slate-800 font-medium">
                    {result.motherName || '—'}
                  </td>
                </tr>
              )}

              {t.showClassSectionGroup && (
                <tr>
                  <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                    <InlineEditable
                      {...editableBindings('classSectionLabel')}
                      value={L.classSectionLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('classSectionLabel', v)}
                    />
                  </th>
                  <td className="py-1 px-2 border-r border-slate-200 font-semibold text-slate-900">
                    {result.className}
                    {hasSectionAvailable ? ` — ${result.sectionName}` : ''}
                  </td>
                  <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                    <InlineEditable
                      {...editableBindings('groupShiftLabel')}
                      value={L.groupShiftLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('groupShiftLabel', v)}
                    />
                  </th>
                  <td className="py-1 px-2 font-semibold text-slate-900">
                    {hasGroupAvailable ? `${result.group} (${result.shift})` : result.shift}
                  </td>
                </tr>
              )}

              {(t.showSystemId || t.showDateOfBirth) && (
                <tr>
                  {t.showSystemId && (
                    <>
                      <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                        <InlineEditable
                          {...editableBindings('studentIdLabel')}
                          value={L.studentIdLabel}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('studentIdLabel', v)}
                        />
                      </th>
                      <td
                        colSpan={t.showDateOfBirth ? 1 : 3}
                        className="py-1 px-2 border-r border-slate-200 font-mono font-semibold tabular-nums text-slate-800"
                      >
                        {result.systemId}
                      </td>
                    </>
                  )}
                  {t.showDateOfBirth && (
                    <>
                      <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                        <InlineEditable
                          {...editableBindings('dobLabel')}
                          value={L.dobLabel}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('dobLabel', v)}
                        />
                      </th>
                      <td
                        colSpan={t.showSystemId ? 1 : 3}
                        className="py-1 px-2 font-mono font-semibold tabular-nums text-slate-800"
                      >
                        {formatDateDDMMYYYY(effectiveDob)}
                      </td>
                    </>
                  )}
                </tr>
              )}

              {gridCustomFields.map((field) => (
                <tr key={field.id}>
                  <th className="py-1 px-2 bg-slate-50 border-r border-slate-200 font-semibold text-slate-600">
                    {field.label}
                  </th>
                  <td colSpan={3} className="py-1 px-2 font-semibold text-slate-900">
                    {getCustomFieldValue(field.id, field.defaultValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div
        className={`${colSpanClass} bg-slate-50/45 ${
          isLandscape ? 'p-2.5' : 'p-3'
        } rounded-xl border border-slate-200 flex gap-3 items-start`}
      >
        {t.showStudentPhoto && (
          <div
            className={`${
              isLandscape ? 'w-14 h-16' : 'w-16 h-20'
            } rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0 flex items-center justify-center`}
          >
            {effectivePhotoUrl ? (
              <img
                src={effectivePhotoUrl}
                alt={result.studentName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-[10px] font-bold text-slate-400 text-center px-1">
                Photo
              </span>
            )}
          </div>
        )}

        <div
          className={`grid ${
            isLandscape ? 'grid-cols-3 gap-x-3 gap-y-1' : 'grid-cols-2 gap-x-4 gap-y-1.5'
          } flex-1`}
        >
          <div className={t.showRollReg ? '' : isLandscape ? 'col-span-3' : 'col-span-2'}>
            <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
              <InlineEditable
                {...editableBindings('candidateNameLabel')}
                value={L.candidateNameLabel}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('candidateNameLabel', v)}
              />
            </span>
            <span
              className="font-bold text-sm text-slate-900 block leading-snug"
              style={{ fontFamily: headingFontCss }}
            >
              {result.studentName}
            </span>
            {t.showBanglaName && effectiveBanglaName && (
              <span className="text-[11px] text-slate-600 block">
                {effectiveBanglaName}
              </span>
            )}
          </div>

          {t.showRollReg && (
            <div>
              <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                <InlineEditable
                  {...editableBindings('rollRegLabel')}
                  value={L.rollRegLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('rollRegLabel', v)}
                />
              </span>
              <span
                className="font-bold font-mono text-sm block tabular-nums"
                style={{ color: t.accentColor }}
              >
                <InlineEditable
                  {...editableBindings('rollPrefix')}
                  value={L.rollPrefix}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('rollPrefix', v)}
                />
                {result.rollNumber}
              </span>
              <span className="text-[10px] font-mono text-slate-600 block tabular-nums">
                <InlineEditable
                  {...editableBindings('regPrefix')}
                  value={L.regPrefix}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('regPrefix', v)}
                />{' '}
                {result.registrationNumber || '—'}
              </span>
            </div>
          )}

          {t.showFatherMother && (
            <>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                  <InlineEditable
                    {...editableBindings('fatherNameLabel')}
                    value={L.fatherNameLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('fatherNameLabel', v)}
                  />
                </span>
                <span className="font-medium text-slate-800">{result.fatherName || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                  <InlineEditable
                    {...editableBindings('motherNameLabel')}
                    value={L.motherNameLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('motherNameLabel', v)}
                  />
                </span>
                <span className="font-medium text-slate-800">{result.motherName || '—'}</span>
              </div>
            </>
          )}

          {t.showClassSectionGroup && (
            <>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                  <InlineEditable
                    {...editableBindings('classSectionLabel')}
                    value={L.classSectionLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('classSectionLabel', v)}
                  />
                </span>
                <span className="font-semibold text-slate-900">
                  {result.className} —{' '}
                  {result.sectionName === 'Common' ? 'Combined Cohort' : result.sectionName}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                  <InlineEditable
                    {...editableBindings('groupShiftLabel')}
                    value={L.groupShiftLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('groupShiftLabel', v)}
                  />
                </span>
                <span className="font-semibold text-slate-900">
                  {result.group} ({result.shift})
                </span>
              </div>
            </>
          )}

          {t.showSystemId && (
            <div>
              <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                <InlineEditable
                  {...editableBindings('studentIdLabel')}
                  value={L.studentIdLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('studentIdLabel', v)}
                />
              </span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {result.systemId}
              </span>
            </div>
          )}

          {t.showDateOfBirth && (
            <div>
              <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                <InlineEditable
                  {...editableBindings('dobLabel')}
                  value={L.dobLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('dobLabel', v)}
                />
              </span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {formatDateDDMMYYYY(effectiveDob)}
              </span>
            </div>
          )}

          {gridCustomFields.map((field) => (
            <div key={field.id}>
              <span className="text-slate-500 block text-[10px] uppercase tracking-wider">
                {field.label}
              </span>
              <span className="font-semibold text-slate-900">
                {getCustomFieldValue(field.id, field.defaultValue)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderGradingScaleCard = (fullWidth = false) => {
    if (!t.showGradingScale || isMarksOnly) return null;

    if (isSimpleTable && !t.sideBySideBioAndScale && !fullWidth) {
      return (
        <div className="w-full border border-slate-300 bg-transparent overflow-hidden">
          <table className="w-full border-collapse text-[9.5px] font-mono tabular-nums text-center">
            <tbody>
              <tr>
                <th className="px-2 py-1 bg-slate-100/65 border-r border-slate-300 text-left font-sans font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap">
                  <InlineEditable
                    {...editableBindings('gradingScaleTitle')}
                    value={L.gradingScaleTitle}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('gradingScaleTitle', v)}
                  />
                </th>
                <td className="px-1.5 py-1 border-r border-slate-300">80–100: <strong>A+</strong> (5.0)</td>
                <td className="px-1.5 py-1 border-r border-slate-300">70–79: <strong>A</strong> (4.0)</td>
                <td className="px-1.5 py-1 border-r border-slate-300">60–69: <strong>A-</strong> (3.5)</td>
                <td className="px-1.5 py-1 border-r border-slate-300">50–59: <strong>B</strong> (3.0)</td>
                <td className="px-1.5 py-1 border-r border-slate-300">40–49: <strong>C</strong> (2.0)</td>
                <td className="px-1.5 py-1 border-r border-slate-300">33–39: <strong>D</strong> (1.0)</td>
                <td className="px-1.5 py-1 text-red-700 font-bold">0–32: F (0.0)</td>
              </tr>
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div
        className={`${
          fullWidth ? 'w-full' : t.sideBySideBioAndScale ? 'sm:col-span-4' : 'w-full'
        } ${
          isSimpleTable
            ? 'bg-transparent border border-slate-300 rounded-none p-2'
            : 'bg-slate-50/45 p-2.5 rounded-xl border border-slate-200'
        } text-[10px]`}
      >
        <span
          className="font-bold text-center block uppercase text-[9px] mb-1 tracking-wider"
          style={{ color: t.accentColor, fontFamily: headingFontCss }}
        >
          <InlineEditable
            {...editableBindings('gradingScaleTitle')}
            value={L.gradingScaleTitle}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('gradingScaleTitle', v)}
          />
        </span>
        <div className="grid grid-cols-3 gap-0.5 text-center font-mono tabular-nums">
          <span className="font-semibold">80–100</span><span>A+</span><span className="font-bold">5.0</span>
          <span className="font-semibold">70–79</span><span>A</span><span className="font-bold">4.0</span>
          <span className="font-semibold">60–69</span><span>A-</span><span className="font-bold">3.5</span>
          <span className="font-semibold">50–59</span><span>B</span><span className="font-bold">3.0</span>
          <span className="font-semibold">40–49</span><span>C</span><span className="font-bold">2.0</span>
          <span className="font-semibold">33–39</span><span>D</span><span className="font-bold">1.0</span>
          <span className="font-semibold text-red-600">0–32</span>
          <span className="text-red-600 font-bold">F</span>
          <span className="text-red-600 font-bold">0.0</span>
        </div>
      </div>
    );
  };

  const renderBioSection = () => (
    <div
      key="bio"
      className={`grid grid-cols-1 ${
        t.showGradingScale && !isMarksOnly && t.sideBySideBioAndScale ? 'sm:grid-cols-12' : ''
      } gap-3 text-xs relative`}
    >
      {renderCandidateBioCard(!(t.showGradingScale && !isMarksOnly && t.sideBySideBioAndScale))}
      {renderGradingScaleCard(false)}
    </div>
  );

  type ConcreteTableColumn =
    | {
        kind:
          | 'sl'
          | 'code'
          | 'subject'
          | 'full'
          | 'pass'
          | 'ct'
          | 'cq'
          | 'mcq'
          | 'prac'
          | 'convertedSubtotal'
          | 'total'
          | 'highest'
          | 'gp'
          | 'grade';
      }
    | { kind: 'custom'; col: { key: string; label: string } };

  const orderedTableColumns: ConcreteTableColumn[] = [];
  const emittedCustomCols = new Set<string>();
  const hasExplicitSplit = t.tableColumnOrder.some(
    (k) => k === 'ct' || k === 'cq' || k === 'mcq' || k === 'prac' || k === 'convertedSubtotal'
  );
  const emitCanonicalSplitOrder = () => {
    if (showCqCol) orderedTableColumns.push({ kind: 'cq' });
    if (showMcqCol) orderedTableColumns.push({ kind: 'mcq' });
    if (showPracCol) orderedTableColumns.push({ kind: 'prac' });
    if (showConvertedSubtotalCol) orderedTableColumns.push({ kind: 'convertedSubtotal' });
    if (ctActive) orderedTableColumns.push({ kind: 'ct' });
    for (const c of customColumns) {
      if (!emittedCustomCols.has(c.key)) {
        emittedCustomCols.add(c.key);
        orderedTableColumns.push({ kind: 'custom', col: c });
      }
    }
  };
  let splitEmitted = false;
  for (const colKey of t.tableColumnOrder) {
    if (colKey === 'sl' && t.showSlCol) orderedTableColumns.push({ kind: 'sl' });
    else if (colKey === 'code' && t.showSubjectCode) orderedTableColumns.push({ kind: 'code' });
    else if (colKey === 'subject') orderedTableColumns.push({ kind: 'subject' });
    else if (colKey === 'full' && t.showFullMarksCol) orderedTableColumns.push({ kind: 'full' });
    else if (colKey === 'pass' && t.showPassMarksCol) orderedTableColumns.push({ kind: 'pass' });
    else if (colKey === 'components') {
      if (!splitEmitted) {
        splitEmitted = true;
        emitCanonicalSplitOrder();
      }
    } else if (hasExplicitSplit && (colKey === 'ct' || colKey === 'cq' || colKey === 'mcq' || colKey === 'prac' || colKey === 'convertedSubtotal')) {
      // Keep canonical base heads -> converted subtotal -> CT -> custom order
      if (!splitEmitted) {
        splitEmitted = true;
        emitCanonicalSplitOrder();
      }
    } else if (colKey === 'total') orderedTableColumns.push({ kind: 'total' });
    else if (colKey === 'highest' && t.showHighestMarksCol)
      orderedTableColumns.push({ kind: 'highest' });
    else if (colKey === 'gp' && t.showGradePointCol && !isMarksOnly)
      orderedTableColumns.push({ kind: 'gp' });
    else if (colKey === 'grade') orderedTableColumns.push({ kind: 'grade' });
  }

  const coreDisplaySubjects = t.separateFourthSubjectRow
    ? displaySubjects.filter((s) => !s.isFourthSubject)
    : displaySubjects;
  const fourthDisplaySubjects = t.separateFourthSubjectRow
    ? displaySubjects.filter((s) => s.isFourthSubject)
    : [];

  const renderSubjectRow = (
    sub: ExamResultRecord['subjects'][number],
    idx: number,
    keyPrefix: string,
    serialStart = idx + 1
  ) => {
    const effectivePass =
      sub.passMarks ?? (sub.fullMarks > 0 ? Math.round(sub.fullMarks * 0.33) : 0);
    const rowCtOn = typeof sub.ctEnabled === 'boolean' ? sub.ctEnabled : ctActive;
    const rowCqOn = typeof sub.cqEnabled === 'boolean' ? sub.cqEnabled : true;
    const rowMcqOn =
      typeof sub.mcqEnabled === 'boolean' ? sub.mcqEnabled : sub.mcq > 0;
    const rowPracOn =
      typeof sub.practicalEnabled === 'boolean' ? sub.practicalEnabled : sub.practical > 0;
    const highestMark = resolvedHighestMarksMap[sub.subjectCode];
    const pairedPapers = sub.combinedPapers || [];

    // Paired Paper Mode: Merged Total/GP OR Independent Individual Rows
    if (pairedPapers.length > 1) {
      const spanRows = pairedPapers.length;
      const isIndividualMode = t.combinedPaperDisplayMode === 'individual-rows';
      return (
        <React.Fragment key={`${keyPrefix}-${sub.subjectCode}-${idx}`}>
          {pairedPapers.map((paper, pIdx) => {
            const paperCtOn =
              typeof paper.ctEnabled === 'boolean'
                ? paper.ctEnabled
                : ctActive && typeof paper.ct === 'number';
            const paperCqOn =
              typeof paper.cqEnabled === 'boolean' ? paper.cqEnabled : true;
            const paperMcqOn =
              typeof paper.mcqEnabled === 'boolean' ? paper.mcqEnabled : paper.mcq > 0;
            const paperPracOn =
              typeof paper.practicalEnabled === 'boolean'
                ? paper.practicalEnabled
                : paper.practical > 0;
            const paperPass =
              paper.passMarks ??
              (paper.fullMarks > 0 ? Math.round(paper.fullMarks * 0.33) : 0);
            const paperPct =
              paper.fullMarks > 0 ? (paper.total / paper.fullMarks) * 100 : 0;
            const paperPassed = !paper.isAbsent && paper.total >= paperPass;
            const paperGrade = !paperPassed
              ? 'F'
              : paperPct >= 80
              ? 'A+'
              : paperPct >= 70
              ? 'A'
              : paperPct >= 60
              ? 'A-'
              : paperPct >= 50
              ? 'B'
              : paperPct >= 40
              ? 'C'
              : 'D';
            const paperGp = !paperPassed
              ? 0
              : paperPct >= 80
              ? 5
              : paperPct >= 70
              ? 4
              : paperPct >= 60
              ? 3.5
              : paperPct >= 50
              ? 3
              : paperPct >= 40
              ? 2
              : 1;

            return (
              <tr
                key={`${keyPrefix}-${sub.subjectCode}-p${pIdx}-${paper.subjectCode}-${idx}`}
                className={`text-center ${sub.isFourthSubject ? 'bg-amber-50/45' : ''}`}
              >
                {orderedTableColumns.map((colDesc, cIdx) => {
                  if (colDesc.kind === 'sl') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-700`}
                      >
                        {serialStart + pIdx}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'code') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-2 text-left font-mono border border-slate-300 text-slate-700 tabular-nums`}
                      >
                        {paper.subjectCode}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'subject') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-2 text-left border border-slate-300 font-medium`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{paper.subjectName}</span>
                          {pIdx === 0 && sub.isFourthSubject && (
                            <span
                              className="px-1.5 py-0.5 font-bold text-[9px] border border-amber-300"
                              style={{
                                backgroundColor: `${t.accentColor}15`,
                                color: t.accentColor,
                              }}
                            >
                              <InlineEditable
                                {...editableBindings('fourthBadgeLabel')}
                                value={L.fourthBadgeLabel}
                                isEditMode={isInlineEditMode}
                                onCommit={(v) => onUpdateLabel?.('fourthBadgeLabel', v)}
                              />
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  }
                  if (colDesc.kind === 'full') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
                      >
                        {paper.fullMarks}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'pass') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-600`}
                      >
                        {paperPass}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'ct') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums bg-amber-50/50`}
                      >
                        {!paperCtOn ? (
                          '—'
                        ) : paper.isAbsent ? (
                          <span className="text-red-600 font-bold">AB</span>
                        ) : (
                          formatCleanMark(paper.ct)
                        )}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'cq') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
                      >
                        {!paperCqOn ? (
                          '—'
                        ) : paper.isAbsent ? (
                          <span className="text-red-600 font-bold">AB</span>
                        ) : (
                          formatCleanMark(paper.cq)
                        )}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'mcq') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
                      >
                        {!paperMcqOn ? (
                          '—'
                        ) : paper.isAbsent ? (
                          <span className="text-red-600 font-bold">AB</span>
                        ) : (
                          formatCleanMark(paper.mcq)
                        )}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'prac') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
                      >
                        {!paperPracOn ? (
                          '—'
                        ) : paper.isAbsent ? (
                          <span className="text-red-600 font-bold">AB</span>
                        ) : (
                          formatCleanMark(paper.practical)
                        )}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'convertedSubtotal') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums bg-sky-50/50 font-semibold`}
                      >
                        {paper.isAbsent ? (
                          <span className="text-red-600 font-bold">AB</span>
                        ) : (
                          formatCleanMark(paper.writtenConvertedSubtotal ?? paper.cq + paper.mcq + paper.practical)
                        )}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'custom') {
                    const matched = (paper.customComponents || []).find(
                      (c) => c.label.trim().toLowerCase() === colDesc.col.key
                    );
                    return (
                      <td
                        key={`c-${cIdx}-${colDesc.col.key}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums bg-indigo-50/30`}
                      >
                        {!matched ? '—' : paper.isAbsent ? <span className="text-red-600 font-bold">AB</span> : formatCleanMark(matched.convertedMarks)}
                      </td>
                    );
                  }

                  if (isIndividualMode) {
                    if (colDesc.kind === 'total') {
                      return (
                        <td
                          key={`c-${cIdx}`}
                          className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-bold`}
                        >
                          {paper.isAbsent ? <span className="text-red-700 font-bold">AB</span> : paper.total}
                        </td>
                      );
                    }
                    if (colDesc.kind === 'highest') {
                      return (
                        <td
                          key={`c-${cIdx}`}
                          className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-700`}
                        >
                          —
                        </td>
                      );
                    }
                    if (colDesc.kind === 'gp') {
                      return (
                        <td
                          key={`c-${cIdx}`}
                          className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
                        >
                          {paper.isAbsent ? '0.0' : paperGp.toFixed(1)}
                        </td>
                      );
                    }
                    return (
                      <td
                        key={`c-${cIdx}`}
                        className={`${rowPy} px-1.5 border border-slate-300 font-bold`}
                      >
                        <span className={!paperPassed ? 'text-red-700 font-bold' : 'text-slate-900'}>
                          {isMarksOnly
                            ? paper.isAbsent
                              ? 'AB'
                              : paperPassed
                              ? 'Pass'
                              : 'Fail'
                            : paperGrade}
                        </span>
                      </td>
                    );
                  }

                  // Vertically merged columns across Paper 1 & Paper 2
                  if (pIdx > 0) {
                    return null;
                  }

                  if (colDesc.kind === 'total') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        rowSpan={spanRows}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-bold align-middle bg-slate-50/70`}
                      >
                        {sub.isAbsent ? (
                          <span className="text-red-700 font-bold">AB</span>
                        ) : (
                          <div>
                            <div>{sub.total}</div>
                            <div className="text-[9px] font-normal text-slate-500">
                              /{sub.fullMarks}
                            </div>
                          </div>
                        )}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'highest') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        rowSpan={spanRows}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-700 bg-amber-50/40 font-semibold align-middle`}
                      >
                        {highestMark !== undefined ? highestMark : sub.isAbsent ? '—' : sub.total}
                      </td>
                    );
                  }
                  if (colDesc.kind === 'gp') {
                    return (
                      <td
                        key={`c-${cIdx}`}
                        rowSpan={spanRows}
                        className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-semibold align-middle`}
                      >
                        {sub.isAbsent ? '0.0' : sub.gradePoint.toFixed(1)}
                      </td>
                    );
                  }
                  return (
                    <td
                      key={`c-${cIdx}`}
                      rowSpan={spanRows}
                      className={`${rowPy} px-1.5 border border-slate-300 font-bold align-middle`}
                    >
                      <span
                        className={
                          sub.isAbsent || !sub.isPassed || sub.letterGrade === 'F'
                            ? 'text-red-700 font-bold'
                            : 'text-slate-900'
                        }
                      >
                        {isMarksOnly
                          ? sub.isAbsent
                            ? 'AB'
                            : sub.isPassed
                            ? 'Pass'
                            : 'Fail'
                          : sub.letterGrade}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </React.Fragment>
      );
    }

    return (
      <tr
        key={`${keyPrefix}-${sub.subjectCode}-${idx}`}
        className={`text-center ${sub.isFourthSubject ? 'bg-amber-50/45' : ''}`}
      >
        {orderedTableColumns.map((colDesc, cIdx) => {
          if (colDesc.kind === 'sl') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-700`}
              >
                {serialStart}
              </td>
            );
          }
          if (colDesc.kind === 'code') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-2 text-left font-mono border border-slate-300 text-slate-700 tabular-nums`}
              >
                {sub.subjectCode}
              </td>
            );
          }
          if (colDesc.kind === 'subject') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-2 text-left border border-slate-300 font-medium`}
              >
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span>{sub.subjectName}</span>
                  {sub.isFourthSubject && (
                    <span
                      className="px-1.5 py-0.5 font-bold text-[9px] border border-amber-300"
                      style={{
                        backgroundColor: `${t.accentColor}15`,
                        color: t.accentColor,
                      }}
                    >
                      <InlineEditable
                        {...editableBindings('fourthBadgeLabel')}
                        value={L.fourthBadgeLabel}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('fourthBadgeLabel', v)}
                      />
                    </span>
                  )}
                </div>
              </td>
            );
          }
          if (colDesc.kind === 'full') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
              >
                {sub.fullMarks}
              </td>
            );
          }
          if (colDesc.kind === 'pass') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-600`}
              >
                {effectivePass}
              </td>
            );
          }
          if (colDesc.kind === 'ct') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums bg-amber-50/50`}
              >
                {!rowCtOn ? (
                  '—'
                ) : sub.isAbsent ? (
                  <span className="text-red-600 font-bold">AB</span>
                ) : (
                  formatCleanMark(sub.ct)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'cq') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
              >
                {!rowCqOn ? (
                  '—'
                ) : sub.isAbsent ? (
                  <span className="text-red-600 font-bold">AB</span>
                ) : (
                  formatCleanMark(sub.cq)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'mcq') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
              >
                {!rowMcqOn ? (
                  '—'
                ) : sub.isAbsent ? (
                  <span className="text-red-600 font-bold">AB</span>
                ) : (
                  formatCleanMark(sub.mcq)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'prac') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
              >
                {!rowPracOn ? (
                  '—'
                ) : sub.isAbsent ? (
                  <span className="text-red-600 font-bold">AB</span>
                ) : (
                  formatCleanMark(sub.practical)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'convertedSubtotal') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums bg-sky-50/50 font-semibold`}
              >
                {sub.isAbsent ? (
                  <span className="text-red-600 font-bold">AB</span>
                ) : (
                  formatCleanMark(sub.writtenConvertedSubtotal ?? sub.cq + sub.mcq + sub.practical)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'custom') {
            const matched = (sub.customComponents || []).find(
              (c) => c.label.trim().toLowerCase() === colDesc.col.key
            );
            return (
              <td
                key={`c-${cIdx}-${colDesc.col.key}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums bg-indigo-50/30`}
              >
                {!matched ? (
                  '—'
                ) : sub.isAbsent ? (
                  <span className="text-red-600 font-bold">AB</span>
                ) : (
                  formatCleanMark(matched.convertedMarks)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'total') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-bold`}
              >
                {sub.isAbsent ? (
                  <span className="text-red-700 font-bold">AB</span>
                ) : (
                  formatCleanMark(sub.total)
                )}
              </td>
            );
          }
          if (colDesc.kind === 'highest') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums text-slate-700 bg-amber-50/40 font-semibold`}
              >
                {highestMark !== undefined ? highestMark : sub.isAbsent ? '—' : sub.total}
              </td>
            );
          }
          if (colDesc.kind === 'gp') {
            return (
              <td
                key={`c-${cIdx}`}
                className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums`}
              >
                {sub.isAbsent ? '0.0' : sub.gradePoint.toFixed(1)}
              </td>
            );
          }
          return (
            <td
              key={`c-${cIdx}`}
              className={`${rowPy} px-1.5 border border-slate-300 font-bold`}
            >
              <span
                className={
                  sub.isAbsent || !sub.isPassed || sub.letterGrade === 'F'
                    ? 'text-red-700 font-bold'
                    : 'text-slate-900'
                }
              >
                {isMarksOnly
                  ? sub.isAbsent
                    ? 'AB'
                    : sub.isPassed
                    ? 'Pass'
                    : 'Fail'
                  : sub.letterGrade}
              </span>
            </td>
          );
        })}
      </tr>
    );
  };

  const renderSimpleTableFooter = () => {
    if (!isSimpleTable) return null;
    const totalPct =
      result.totalFullMarks > 0
        ? ((result.totalMarksObtained / result.totalFullMarks) * 100).toFixed(1)
        : '0.0';

    const subjectColIdx = orderedTableColumns.findIndex((c) => c.kind === 'subject');
    const codeColIdx = orderedTableColumns.findIndex((c) => c.kind === 'code');
    const labelLeadCount =
      subjectColIdx >= 0
        ? subjectColIdx + 1
        : codeColIdx >= 0
        ? codeColIdx + 1
        : 0;
    const canAlignToColumns =
      labelLeadCount > 0 &&
      orderedTableColumns
        .slice(0, labelLeadCount)
        .every((c) => c.kind === 'sl' || c.kind === 'code' || c.kind === 'subject');

    return (
      <tfoot>
        {canAlignToColumns && (
          <tr className="bg-slate-100/65 border-t-2 border-slate-400 font-bold text-center text-slate-950">
            <th
              colSpan={labelLeadCount}
              className={`${rowPy} px-2.5 border border-slate-300 text-right uppercase tracking-wider text-[10.5px]`}
            >
              <InlineEditable
                {...editableBindings('grandTotalLabel')}
                value={L.grandTotalLabel}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('grandTotalLabel', v)}
              />
            </th>
            {orderedTableColumns.slice(labelLeadCount).map((colDesc, idx) => {
              if (colDesc.kind === 'full') {
                return (
                  <td
                    key={`f-${idx}`}
                    className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-bold`}
                  >
                    {result.totalFullMarks}
                  </td>
                );
              }
              if (colDesc.kind === 'total') {
                return (
                  <td
                    key={`f-${idx}`}
                    className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-extrabold text-slate-950 bg-slate-200/55`}
                  >
                    {result.totalMarksObtained}
                  </td>
                );
              }
              if (colDesc.kind === 'gp') {
                return (
                  <td
                    key={`f-${idx}`}
                    className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-extrabold`}
                    style={{ color: t.accentColor }}
                  >
                    {result.finalGPA.toFixed(2)}
                  </td>
                );
              }
              if (colDesc.kind === 'grade') {
                return (
                  <td
                    key={`f-${idx}`}
                    className={`${rowPy} px-1.5 border border-slate-300 font-mono tabular-nums font-extrabold ${
                      result.isPassed ? 'text-emerald-800' : 'text-red-700'
                    }`}
                  >
                    {isMarksOnly
                      ? result.isPassed
                        ? 'PASS'
                        : 'FAIL'
                      : result.finalLetterGrade}
                  </td>
                );
              }
              return (
                <td
                  key={`f-${idx}`}
                  className={`${rowPy} px-1.5 border border-slate-300 text-slate-400`}
                >
                  —
                </td>
              );
            })}
          </tr>
        )}
        <tr className="bg-transparent border-t border-slate-300">
          <td colSpan={orderedTableColumns.length} className="p-0 border border-slate-300">
            <div
              className={`grid grid-cols-2 ${
                t.showMeritRank ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              } divide-y sm:divide-y-0 sm:divide-x divide-slate-300 text-[11px]`}
            >
              <div className="py-1.5 px-2.5 flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Grand Total:</span>
                <span className="font-mono font-bold tabular-nums text-slate-950">
                  {result.totalMarksObtained}/{result.totalFullMarks} ({totalPct}%)
                </span>
              </div>
              <div className="py-1.5 px-2.5 flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">
                  {isMarksOnly ? 'Percentage:' : 'GPA & Grade:'}
                </span>
                <span
                  className="font-mono font-extrabold tabular-nums"
                  style={{ color: t.accentColor }}
                >
                  {isMarksOnly
                    ? `${totalPct}%`
                    : `${result.finalGPA.toFixed(2)} (${result.finalLetterGrade})`}
                </span>
              </div>
              <div className="py-1.5 px-2.5 flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Result Status:</span>
                <span
                  className={`font-bold uppercase text-[10.5px] ${
                    result.isPassed ? 'text-emerald-800' : 'text-red-700'
                  }`}
                >
                  {result.isPassed ? L.passedStatusText : L.failedStatusText}
                </span>
              </div>
              {t.showMeritRank && (
                <div className="py-1.5 px-2.5 flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-600">Merit Position:</span>
                  <span className="font-mono font-bold tabular-nums text-slate-950">
                    Class #{result.classRank || 1}
                    {hasSectionAvailable ? ` · Sec #${result.sectionRank || 1}` : ''}
                  </span>
                </div>
              )}
            </div>
            {!isMarksOnly && t.showCoreGpaAndBonus && (
              <div className="border-t border-slate-200 px-2.5 py-1 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-600">
                <span>
                  <InlineEditable
                    {...editableBindings('coreGpaLabel')}
                    value={L.coreGpaLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('coreGpaLabel', v)}
                  />{' '}
                  <strong className="text-slate-900">{result.gpaWithoutFourth.toFixed(2)}</strong>
                  {' · '}
                  <InlineEditable
                    {...editableBindings('fourthBonusLabel')}
                    value={L.fourthBonusLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('fourthBonusLabel', v)}
                  />{' '}
                  <strong className="text-slate-900">+{result.fourthSubjectBonus.toFixed(2)}</strong>
                </span>
                {!result.isPassed && result.failedSubjectCodes.length > 0 && (
                  <span className="text-red-700 font-semibold">
                    Failed Subjects: {result.failedSubjectCodes.join(', ')}
                  </span>
                )}
              </div>
            )}
          </td>
        </tr>
      </tfoot>
    );
  };

  const renderColumnHeaderCell = (colDesc: ConcreteTableColumn, cIdx: number, rowSpan = 1) => {
    if (colDesc.kind === 'sl') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-1.5 border border-slate-300 text-center w-[44px]`}
        >
          <InlineEditable
            {...editableBindings('slColLabel')}
            value={L.slColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('slColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'code') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-2 border border-slate-300 text-left min-w-[54px] w-[70px]`}
        >
          <InlineEditable
            {...editableBindings('codeColLabel')}
            value={L.codeColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('codeColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'subject') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-2 border border-slate-300 text-left`}
        >
          <InlineEditable
            {...editableBindings('subjectColLabel')}
            value={L.subjectColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('subjectColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'full') {
      return (
        <th key={`h-${cIdx}`} rowSpan={rowSpan} className={`${rowPy} px-1.5 border border-slate-300`}>
          <InlineEditable
            {...editableBindings('fullColLabel')}
            value={L.fullColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('fullColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'pass') {
      return (
        <th key={`h-${cIdx}`} rowSpan={rowSpan} className={`${rowPy} px-1.5 border border-slate-300`}>
          <InlineEditable
            {...editableBindings('passColLabel')}
            value={L.passColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('passColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'ct') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-1.5 border border-slate-300 bg-amber-50 text-amber-900`}
        >
          <InlineEditable
            {...editableBindings('ctColLabel')}
            value={L.ctColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('ctColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'cq') {
      return (
        <th key={`h-${cIdx}`} rowSpan={rowSpan} className={`${rowPy} px-1.5 border border-slate-300`}>
          <InlineEditable
            {...editableBindings('cqColLabel')}
            value={L.cqColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('cqColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'mcq') {
      return (
        <th key={`h-${cIdx}`} rowSpan={rowSpan} className={`${rowPy} px-1.5 border border-slate-300`}>
          <InlineEditable
            {...editableBindings('mcqColLabel')}
            value={L.mcqColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('mcqColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'prac') {
      return (
        <th key={`h-${cIdx}`} rowSpan={rowSpan} className={`${rowPy} px-1.5 border border-slate-300`}>
          <InlineEditable
            {...editableBindings('pracColLabel')}
            value={L.pracColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('pracColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'convertedSubtotal') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-1.5 border border-slate-300 bg-sky-50 text-sky-900 font-semibold`}
        >
          <InlineEditable
            {...editableBindings('convertedSubtotalColLabel')}
            value={convertedSubtotalHeaderLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('convertedSubtotalColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'custom') {
      return (
        <th
          key={`h-${cIdx}-${colDesc.col.key}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-1.5 border border-slate-300 bg-indigo-50/70 text-indigo-900`}
        >
          {colDesc.col.label}
        </th>
      );
    }
    if (colDesc.kind === 'total') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-1.5 border border-slate-300 font-bold`}
        >
          <InlineEditable
            {...editableBindings('totalColLabel')}
            value={L.totalColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('totalColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'highest') {
      return (
        <th
          key={`h-${cIdx}`}
          rowSpan={rowSpan}
          className={`${rowPy} px-1.5 border border-slate-300 bg-amber-50/80 text-amber-950 font-bold`}
        >
          <InlineEditable
            {...editableBindings('highestColLabel')}
            value={L.highestColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('highestColLabel', v)}
          />
        </th>
      );
    }
    if (colDesc.kind === 'gp') {
      return (
        <th key={`h-${cIdx}`} rowSpan={rowSpan} className={`${rowPy} px-1.5 border border-slate-300`}>
          <InlineEditable
            {...editableBindings('gpColLabel')}
            value={L.gpColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('gpColLabel', v)}
          />
        </th>
      );
    }
    return (
      <th
        key={`h-${cIdx}`}
        rowSpan={rowSpan}
        className={`${rowPy} px-1.5 border border-slate-300 font-bold`}
      >
        {isMarksOnly ? (
          'Status'
        ) : (
          <InlineEditable
            {...editableBindings('gradeColLabel')}
            value={L.gradeColLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('gradeColLabel', v)}
          />
        )}
      </th>
    );
  };

  const findHeaderGroupForCol = (colDesc: ConcreteTableColumn) => {
    if (!t.marksHeaderGroups || t.marksHeaderGroups.length === 0) return null;
    const matchKey: MarksheetTableColumnKey =
      colDesc.kind === 'custom' ? 'components' : colDesc.kind;
    return (
      t.marksHeaderGroups.find(
        (grp) =>
          grp.columnKeys.includes(matchKey) ||
          ((colDesc.kind === 'ct' ||
            colDesc.kind === 'cq' ||
            colDesc.kind === 'mcq' ||
            colDesc.kind === 'prac' ||
            colDesc.kind === 'convertedSubtotal' ||
            colDesc.kind === 'custom') &&
            grp.columnKeys.includes('components'))
      ) || null
    );
  };

  const activeGroupSegments: Array<{
    group: MarksTableGroupHeaderSchema | null;
    cols: Array<{ col: ConcreteTableColumn; cIdx: number }>;
  }> = [];
  for (let i = 0; i < orderedTableColumns.length; i++) {
    const col = orderedTableColumns[i];
    const grp = findHeaderGroupForCol(col);
    const last = activeGroupSegments[activeGroupSegments.length - 1];
    if (grp && last && last.group?.id === grp.id) {
      last.cols.push({ col, cIdx: i });
    } else {
      activeGroupSegments.push({ group: grp, cols: [{ col, cIdx: i }] });
    }
  }
  const hasAnyGroupedHeader = activeGroupSegments.some((seg) => seg.group !== null);

  let runningSlCounter = 1;

  const renderTableSection = () => (
    <div
      key="table"
      className="ms-table-wrap overflow-x-auto md:overflow-visible print:overflow-visible relative"
    >
      <table className="w-full text-left border-collapse text-[11px] border border-slate-400 bg-transparent">
        <thead>
          {hasAnyGroupedHeader ? (
            <>
              <tr className="bg-slate-100/65 text-slate-900 font-bold text-center">
                {activeGroupSegments.map((seg, segIdx) => {
                  if (seg.group) {
                    return (
                      <th
                        key={`grp-${seg.group.id}-${segIdx}`}
                        colSpan={seg.cols.length}
                        className="py-1 px-2 border border-slate-300 text-[10.5px] uppercase tracking-wider"
                        style={{ backgroundColor: seg.group.bgColor || 'rgba(226, 232, 240, 0.7)' }}
                      >
                        {seg.group.label}
                      </th>
                    );
                  }
                  return seg.cols.map(({ col, cIdx }) => renderColumnHeaderCell(col, cIdx, 2));
                })}
              </tr>
              <tr className="bg-slate-100/65 text-slate-900 font-bold text-center">
                {activeGroupSegments
                  .filter((seg) => seg.group !== null)
                  .flatMap((seg) => seg.cols)
                  .map(({ col, cIdx }) => renderColumnHeaderCell(col, cIdx, 1))}
              </tr>
            </>
          ) : (
            <tr className="bg-slate-100/65 text-slate-900 font-bold text-center">
              {orderedTableColumns.map((colDesc, cIdx) => renderColumnHeaderCell(colDesc, cIdx, 1))}
            </tr>
          )}
        </thead>
        <tbody className="divide-y divide-slate-200">
          {coreDisplaySubjects.map((sub, idx) => {
            const startSl = runningSlCounter;
            runningSlCounter += Math.max(1, sub.combinedPapers?.length || 1);
            return renderSubjectRow(sub, idx, 'core', startSl);
          })}
          {fourthDisplaySubjects.length > 0 && (
            <>
              <tr className="bg-slate-100/90 border-t-2 border-slate-300">
                <td
                  colSpan={orderedTableColumns.length}
                  className="py-1 px-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-700 border border-slate-300"
                >
                  <InlineEditable
                    {...editableBindings('fourthSectionLabel')}
                    value={L.fourthSectionLabel}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('fourthSectionLabel', v)}
                  />
                </td>
              </tr>
              {fourthDisplaySubjects.map((sub, idx) => {
                const startSl = runningSlCounter;
                runningSlCounter += Math.max(1, sub.combinedPapers?.length || 1);
                return renderSubjectRow(sub, idx, 'fourth', startSl);
              })}
            </>
          )}
        </tbody>
        {renderSimpleTableFooter()}
      </table>
    </div>
  );

  const renderSummarySection = (stackedVertical = false) => {
    if (isSimpleTable) return null;
    return (
    <div
      key="summary"
      className={`${stackedVertical ? 'p-2.5 space-y-2' : 'p-3 grid grid-cols-1 gap-3'} ${
        !stackedVertical ? (t.showMeritRank ? 'md:grid-cols-3' : 'md:grid-cols-2') : ''
      } bg-slate-50/45 rounded-xl border border-slate-200 text-xs relative`}
    >
      <div className="space-y-0.5">
        <span className="text-[10px] text-slate-500 font-semibold uppercase block">
          <InlineEditable
            {...editableBindings('aggregateTitle')}
            value={L.aggregateTitle}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('aggregateTitle', v)}
          />
        </span>
        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
          {result.totalMarksObtained} / {result.totalFullMarks}{' '}
          <InlineEditable
            {...editableBindings('marksUnitLabel')}
            value={L.marksUnitLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('marksUnitLabel', v)}
          />
        </div>
        <div className="text-[11px] text-slate-600 font-mono tabular-nums">
          <InlineEditable
            {...editableBindings('scoreRatioLabel')}
            value={L.scoreRatioLabel}
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('scoreRatioLabel', v)}
          />{' '}
          {result.totalFullMarks > 0
            ? `${Math.round((result.totalMarksObtained / result.totalFullMarks) * 100)}%`
            : '0%'}
        </div>
      </div>

      <div
        className={`space-y-0.5 ${
          stackedVertical
            ? 'border-t border-slate-200 pt-2'
            : 'border-y md:border-y-0 md:border-l border-slate-200 md:pl-3 py-2 md:py-0'
        }`}
      >
        <span className="text-[10px] text-slate-500 font-semibold uppercase block">
          {isMarksOnly ? (
            'Percentage & Result Standing'
          ) : (
            <InlineEditable
              {...editableBindings('gpaTitle')}
              value={L.gpaTitle}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('gpaTitle', v)}
            />
          )}
        </span>
        <div className="flex items-center gap-2">
          <span
            className="text-xl font-extrabold font-mono tabular-nums"
            style={{ color: t.accentColor }}
          >
            {isMarksOnly
              ? `${
                  result.totalFullMarks > 0
                    ? ((result.totalMarksObtained / result.totalFullMarks) * 100).toFixed(1)
                    : '0.0'
                }%`
              : result.finalGPA.toFixed(2)}
          </span>
          <span
            className={`px-2 py-0.5 rounded text-xs font-bold ${
              result.isPassed
                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                : 'bg-red-100 text-red-900 border border-red-300'
            }`}
          >
            {isMarksOnly ? (
              result.isPassed ? 'PASSED' : 'FAILED'
            ) : (
              <>
                <InlineEditable
                  {...editableBindings('gradePrefixLabel')}
                  value={L.gradePrefixLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('gradePrefixLabel', v)}
                />{' '}
                {result.finalLetterGrade}
              </>
            )}
          </span>
        </div>
        {!isMarksOnly && t.showCoreGpaAndBonus && (
          <div className="text-[10px] font-mono text-slate-600 tabular-nums">
            <InlineEditable
              {...editableBindings('coreGpaLabel')}
              value={L.coreGpaLabel}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('coreGpaLabel', v)}
            />{' '}
            <strong>{result.gpaWithoutFourth.toFixed(2)}</strong> &bull;{' '}
            <InlineEditable
              {...editableBindings('fourthBonusLabel')}
              value={L.fourthBonusLabel}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('fourthBonusLabel', v)}
            />{' '}
            <strong>+{result.fourthSubjectBonus.toFixed(2)}</strong>
          </div>
        )}
      </div>

      {t.showMeritRank && (
        <div
          className={`space-y-1 ${
            stackedVertical
              ? 'border-t border-slate-200 pt-2'
              : 'border-t md:border-t-0 md:border-l border-slate-200 md:pl-3 pt-2 md:pt-0'
          }`}
        >
          <span className="text-[10px] text-slate-500 font-semibold uppercase block">
            <InlineEditable
              {...editableBindings('meritTitle')}
              value={L.meritTitle}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('meritTitle', v)}
            />
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="px-2 py-0.5 rounded font-bold font-mono text-[11px] tabular-nums"
              style={{
                backgroundColor: `${t.accentColor}15`,
                color: t.accentColor,
              }}
            >
              <InlineEditable
                {...editableBindings('classRankLabel')}
                value={L.classRankLabel}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('classRankLabel', v)}
              />{' '}
              #{result.classRank || 1}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 font-bold font-mono text-[11px] tabular-nums">
              <InlineEditable
                {...editableBindings('sectionRankLabel')}
                value={L.sectionRankLabel}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateLabel?.('sectionRankLabel', v)}
              />{' '}
              #{result.sectionRank || 1}
            </span>
          </div>
          <div className="pt-0.5">
            {result.isPassed ? (
              <span className="text-emerald-800 font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <InlineEditable
                  {...editableBindings('passedStatusText')}
                  value={meta.promotionStatus || L.passedStatusText}
                  isEditMode={isInlineEditMode && !meta.promotionStatus}
                  onCommit={(v) => onUpdateLabel?.('passedStatusText', v)}
                />
              </span>
            ) : (
              <span className="text-red-700 font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{promotionText}</span>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
  };

  const renderAttendanceSection = () => {
    if (!t.showAttendanceConduct && footerCustomFields.length === 0) return null;
    return (
      <div
        key="attendance"
        className={`p-2.5 ${
          isSimpleTable
            ? 'bg-transparent border border-slate-300 rounded-none'
            : 'bg-slate-50/45 rounded-xl border border-slate-200'
        } text-xs space-y-1.5 relative`}
      >
        {t.showAttendanceConduct && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono text-slate-600 border-b border-slate-200 pb-1.5 tabular-nums">
              <span>
                <InlineEditable
                  {...editableBindings('workingDaysLabel')}
                  value={L.workingDaysLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('workingDaysLabel', v)}
                />{' '}
                <strong className="text-slate-900">
                  {workingDays !== undefined ? workingDays : '—'}
                </strong>{' '}
                &bull;{' '}
                <InlineEditable
                  {...editableBindings('daysPresentLabel')}
                  value={L.daysPresentLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('daysPresentLabel', v)}
                />{' '}
                <strong className="text-slate-900">
                  {daysPresent !== undefined ? daysPresent : '—'}
                  {attendancePct ? ` (${attendancePct})` : ''}
                </strong>
              </span>
              <span>
                <InlineEditable
                  {...editableBindings('conductLabel')}
                  value={L.conductLabel}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('conductLabel', v)}
                />{' '}
                <strong className="text-emerald-800 font-bold">
                  {conductValue || '—'}
                </strong>
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
                <InlineEditable
                  {...editableBindings('remarkTitle')}
                  value={L.remarkTitle}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('remarkTitle', v)}
                />
              </span>
              <p className="text-[11px] text-slate-800 italic mt-0.5">
                <InlineEditable
                  {...editableBindings(
                    result.isPassed ? 'defaultPassRemark' : 'defaultFailRemark'
                  )}
                  value={teacherRemark}
                  isEditMode={
                    isInlineEditMode && !meta.teacherRemark && !result.teacherRemarks
                  }
                  multiline
                  onCommit={(v) =>
                    onUpdateLabel?.(
                      result.isPassed ? 'defaultPassRemark' : 'defaultFailRemark',
                      v
                    )
                  }
                />
              </p>
            </div>
          </>
        )}

        {footerCustomFields.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/80">
            {footerCustomFields.map((field) => (
              <div key={field.id} className="text-[11px]">
                <span className="font-semibold text-slate-500">{field.label}: </span>
                <span className="font-bold text-slate-900">
                  {getCustomFieldValue(field.id, field.defaultValue)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderSignaturesSection = () => (
    <div key="signatures" className={`space-y-2 ${isLandscape ? 'pt-2' : 'pt-3'} relative`}>
      <div className="flex flex-wrap items-end justify-between gap-4 text-xs">
        {t.showQrVerification && (
          <div className="flex items-center gap-2.5">
            {qrCodeDataUrl ? (
              <img
                src={qrCodeDataUrl}
                alt="Verification QR"
                className={`${
                  isLandscape ? 'w-12 h-12' : 'w-14 h-14'
                } border border-slate-200 p-0.5 bg-white shadow-xs`}
              />
            ) : (
              <div
                className={`${
                  isLandscape ? 'w-12 h-12' : 'w-14 h-14'
                } border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400`}
              >
                <QrCode className="w-6 h-6" />
              </div>
            )}
            <div className="text-[9px] font-mono text-slate-500 max-w-[165px]">
              <span className="font-bold block text-slate-800">
                <InlineEditable
                  {...editableBindings('qrTitle')}
                  value={L.qrTitle}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('qrTitle', v)}
                />
              </span>
              <InlineEditable
                {...editableBindings('qrSubtitle')}
                value={L.qrSubtitle}
                isEditMode={isInlineEditMode}
                multiline
                onCommit={(v) => onUpdateLabel?.('qrSubtitle', v)}
              />
            </div>
          </div>
        )}

        <div className="flex flex-1 justify-around items-end pl-2 gap-4">
          {signatories.map((sig) => (
            <div key={sig.id} className="text-center min-w-[100px]">
              <div
                className={`w-28 mx-auto border-b border-slate-900 mb-1 ${
                  isLandscape ? 'h-7' : 'h-8'
                } flex items-end justify-center`}
              >
                {sig.signatureImgUrl ? (
                  <img
                    src={sig.signatureImgUrl}
                    alt={sig.name}
                    referrerPolicy="no-referrer"
                    className="max-h-7 w-auto object-contain mb-0.5"
                  />
                ) : (
                  <span className="font-serif italic text-[11px] text-slate-700 pb-0.5">
                    {sig.name}
                  </span>
                )}
              </div>
              <span className="font-bold text-[10px] block text-slate-900">
                {sig.title}
              </span>
              {sig.signatureImgUrl && (
                <span className="text-[9px] text-slate-500 block">{sig.name}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {(L.footerNoteText || isInlineEditMode) && !t.labelStyles.footerNoteText?.hidden && (
        <div className="pt-1 border-t border-slate-200/80 text-center text-[9px] text-slate-500">
          <InlineEditable
            {...editableBindings('footerNoteText')}
            value={L.footerNoteText}
            placeholder="Optional bottom footer disclaimer or institution note (click to edit)"
            isEditMode={isInlineEditMode}
            onCommit={(v) => onUpdateLabel?.('footerNoteText', v)}
          />
        </div>
      )}
    </div>
  );

  const renderSectionById = (sectionId: MarksheetSectionId) => {
    switch (sectionId) {
      case 'header':
        return (
          <React.Fragment key="header-group">
            {renderHeaderSection()}
            {renderTextBlocksForPlacement('below-header')}
          </React.Fragment>
        );
      case 'bio':
        return renderBioSection();
      case 'table':
        return (
          <React.Fragment key="table-group">
            {renderTextBlocksForPlacement('above-table')}
            {renderTableSection()}
          </React.Fragment>
        );
      case 'summary':
        return (
          <React.Fragment key="summary-group">
            {renderSummarySection(false)}
            {renderTextBlocksForPlacement('below-summary')}
          </React.Fragment>
        );
      case 'attendance':
        return renderAttendanceSection();
      case 'custom-blocks':
        return (
          <React.Fragment key="custom-blocks-group">
            {renderTextBlocksForPlacement('above-signatures')}
          </React.Fragment>
        );
      case 'signatures':
        return renderSignaturesSection();
      default:
        return null;
    }
  };

  const formatOrdinal = (n: number): string => {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    switch (n % 10) {
      case 1:
        return `${n}st`;
      case 2:
        return `${n}nd`;
      case 3:
        return `${n}rd`;
      default:
        return `${n}th`;
    }
  };

  const renderBdAcademicTranscript = () => {
    const g = t.bdBoardGeometry;
    const cw = g.columnWidths;
    const colStyle = (w?: number): React.CSSProperties | undefined =>
      w && w > 0 ? { width: `${w}px`, minWidth: `${w}px` } : undefined;
    const cellPadStyle: React.CSSProperties = {
      paddingTop: `${g.tableCellPadY}px`,
      paddingBottom: `${g.tableCellPadY}px`,
      paddingLeft: `${g.tableCellPadX}px`,
      paddingRight: `${g.tableCellPadX}px`,
    };

    const showSl = t.showSlCol !== false;
    const showCode = t.showSubjectCode !== false;
    const showFull = t.showFullMarksCol !== false;
    const showPass = t.showPassMarksCol === true;
    const showHighest = t.showHighestMarksCol === true;
    const showGp = t.showGradePointCol !== false;
    const showCoreAndBonus = t.showCoreGpaAndBonus !== false;

    const bdCoreSubjects = displaySubjects.filter((s) => !s.isFourthSubject);
    const bdFourthSubjects = displaySubjects.filter((s) => s.isFourthSubject);

    type BdVisualRow = {
      sl: number;
      code: string;
      name: string;
      fullMarks: number;
      passMarks: number;
      ct?: number;
      ctOn: boolean;
      cq: number;
      cqOn: boolean;
      mcq: number;
      mcqOn: boolean;
      prac: number;
      pracOn: boolean;
      writtenConvertedSubtotal?: number;
      customComponents?: ExamResultRecord['subjects'][number]['customComponents'];
      isAbsent: boolean;
      totalMarks: number;
      highestMarks?: number;
      letterGrade: string;
      gradePoint: number;
      isPassed: boolean;
      showGroupMergedCells: boolean;
      groupRowSpan: number;
    };

    const flattenSubjectsForBd = (
      list: ExamResultRecord['subjects'],
      startingSl: number
    ): BdVisualRow[] => {
      const out: BdVisualRow[] = [];
      let slCursor = startingSl;
      for (const sub of list) {
        const subHighest =
          resolvedHighestMarksMap[sub.subjectCode] ??
          resolvedHighestMarksMap[sub.subjectName.toLowerCase()];
        const papers = sub.combinedPapers || [];
        if (papers.length > 1) {
          const isIndividual = t.combinedPaperDisplayMode === 'individual-rows';
          papers.forEach((p, pIdx) => {
            const pPass = p.passMarks ?? (p.fullMarks > 0 ? Math.round(p.fullMarks * 0.33) : 0);
            const pPct = p.fullMarks > 0 ? (p.total / p.fullMarks) * 100 : 0;
            const pOk = !p.isAbsent && p.total >= pPass;
            const pGrade = !pOk
              ? 'F'
              : pPct >= 80
              ? 'A+'
              : pPct >= 70
              ? 'A'
              : pPct >= 60
              ? 'A-'
              : pPct >= 50
              ? 'B'
              : pPct >= 40
              ? 'C'
              : 'D';
            const pGp = !pOk
              ? 0
              : pPct >= 80
              ? 5
              : pPct >= 70
              ? 4
              : pPct >= 60
              ? 3.5
              : pPct >= 50
              ? 3
              : pPct >= 40
              ? 2
              : 1;

            out.push({
              sl: slCursor++,
              code: p.subjectCode,
              name: p.subjectName,
              fullMarks: p.fullMarks,
              passMarks: pPass,
              ct: p.ct,
              ctOn: typeof p.ctEnabled === 'boolean' ? p.ctEnabled : ctActive && typeof p.ct === 'number',
              cq: p.cq,
              cqOn: typeof p.cqEnabled === 'boolean' ? p.cqEnabled : true,
              mcq: p.mcq,
              mcqOn: typeof p.mcqEnabled === 'boolean' ? p.mcqEnabled : p.mcq > 0,
              prac: p.practical,
              pracOn: typeof p.practicalEnabled === 'boolean' ? p.practicalEnabled : p.practical > 0,
              writtenConvertedSubtotal: p.writtenConvertedSubtotal ?? p.cq + p.mcq + p.practical,
              customComponents: p.customComponents,
              isAbsent: Boolean(p.isAbsent),
              totalMarks: isIndividual ? p.total : sub.total,
              highestMarks: subHighest,
              letterGrade: isIndividual ? pGrade : sub.letterGrade,
              gradePoint: isIndividual ? pGp : sub.gradePoint,
              isPassed: isIndividual ? pOk : sub.isPassed,
              showGroupMergedCells: isIndividual || pIdx === 0,
              groupRowSpan: isIndividual ? 1 : papers.length,
            });
          });
        } else {
          out.push({
            sl: slCursor++,
            code: sub.subjectCode,
            name: sub.subjectName,
            fullMarks: sub.fullMarks,
            passMarks:
              sub.passMarks ?? (sub.fullMarks > 0 ? Math.round(sub.fullMarks * 0.33) : 0),
            ct: sub.ct,
            ctOn: typeof sub.ctEnabled === 'boolean' ? sub.ctEnabled : ctActive,
            cq: sub.cq,
            cqOn: typeof sub.cqEnabled === 'boolean' ? sub.cqEnabled : true,
            mcq: sub.mcq,
            mcqOn: typeof sub.mcqEnabled === 'boolean' ? sub.mcqEnabled : sub.mcq > 0,
            prac: sub.practical,
            pracOn: typeof sub.practicalEnabled === 'boolean' ? sub.practicalEnabled : sub.practical > 0,
            writtenConvertedSubtotal: sub.writtenConvertedSubtotal ?? sub.cq + sub.mcq + sub.practical,
            customComponents: sub.customComponents,
            isAbsent: Boolean(sub.isAbsent),
            totalMarks: sub.total,
            highestMarks: subHighest,
            letterGrade: sub.letterGrade,
            gradePoint: sub.gradePoint,
            isPassed: sub.isPassed,
            showGroupMergedCells: true,
            groupRowSpan: 1,
          });
        }
      }
      return out;
    };

    const coreRows = flattenSubjectsForBd(bdCoreSubjects, 1);
    const fourthRows = flattenSubjectsForBd(bdFourthSubjects, coreRows.length + 1);
    const totalCoreRows = coreRows.length;
    const hasAdditionalBand = fourthRows.length > 0;
    const totalBodySpan =
      totalCoreRows + (hasAdditionalBand ? 1 + fourthRows.length : 0);

    const leftDataColCount =
      (showSl ? 1 : 0) +
      (showCode ? 1 : 0) +
      1 + // subject name
      (showFull ? 1 : 0) +
      (showPass ? 1 : 0) +
      (showCqCol ? 1 : 0) +
      (showMcqCol ? 1 : 0) +
      (showPracCol ? 1 : 0) +
      (showConvertedSubtotalCol ? 1 : 0) +
      (ctActive ? 1 : 0) +
      customColumns.length +
      1 + // total marks
      (showHighest ? 1 : 0) +
      1 + // letter grade
      (showGp ? 1 : 0);

    const locationParts: string[] = [];
    if (t.boardUpazila || t.boardDistrict) {
      const locSegs = [
        t.boardUpazila ? `Upazila: ${t.boardUpazila}` : '',
        t.boardDistrict ? `District: ${t.boardDistrict}` : '',
      ].filter(Boolean);
      if (locSegs.length > 0) locationParts.push(locSegs.join(', '));
    } else if (cmsConfig.address) {
      locationParts.push(cmsConfig.address);
    }
    if (cmsConfig.eiin) locationParts.push(`EIIN: ${cmsConfig.eiin}`);
    if (t.boardSchoolCode || cmsConfig.boardCode) {
      locationParts.push(`School Code: ${t.boardSchoolCode || cmsConfig.boardCode}`);
    }
    const boardMetaText = L.schoolMetaOverride || locationParts.join(' | ');
    const serialNumberText = `${t.serialPrefix || 'SCH'}-${exam?.academicYear || result.academicYear}-${String(result.rollNumber || 1).padStart(4, '0')}`;
    const studentTypeValue =
      meta.studentType || L.defaultStudentType || 'Regular';
    const meritPosValue =
      meta.meritPositionOverride ||
      (result.classRank ? formatOrdinal(result.classRank) : 'N/A');
    const publishDateValue =
      t.publicationDate ||
      (exam?.publishedAt
        ? formatDateDDMMYYYY(exam.publishedAt.slice(0, 10))
        : formatDateDDMMYYYY(new Date().toISOString().slice(0, 10)));

    const summaryItems: Array<{
      labelKey: keyof MarksheetLabelsConfig;
      label: string;
      value: string;
      valueLabelKey?: keyof MarksheetLabelsConfig;
      statusColor?: string;
    }> = [
      {
        labelKey: 'bdTotalMarksLabel',
        label: L.bdTotalMarksLabel || 'Total Marks Obtained:',
        value: `${result.totalMarksObtained} / ${result.totalFullMarks}`,
      },
      ...(t.showWorkingDaysBox !== false
        ? [
            {
              labelKey: 'bdWorkingDaysLabel' as keyof MarksheetLabelsConfig,
              label: L.bdWorkingDaysLabel || 'Working Days:',
              value: workingDays !== undefined ? String(workingDays) : '—',
            },
          ]
        : []),
      ...(t.showDaysPresentBox !== false
        ? [
            {
              labelKey: 'bdDaysPresentLabel' as keyof MarksheetLabelsConfig,
              label: L.bdDaysPresentLabel || 'Days Present:',
              value: daysPresent !== undefined ? String(daysPresent) : '—',
            },
          ]
        : []),
      {
        labelKey: 'bdResultStatusLabel',
        label: L.bdResultStatusLabel || 'Result Status:',
        value: result.isPassed
          ? L.bdPassedValueText || 'PASSED'
          : L.bdFailedValueText || 'FAILED',
        valueLabelKey: result.isPassed ? 'bdPassedValueText' : 'bdFailedValueText',
        statusColor: result.isPassed ? '#15803d' : '#b91c1c',
      },
    ];

    const bioLeftFr = Math.min(8, Math.max(4, g.bioLeftColSpan));
    const bioRightFr = 12 - bioLeftFr;

    return (
      <div
        className="border space-y-2.5 bg-transparent relative"
        style={{
          borderColor: t.accentColor,
          padding: `${g.innerPaddingPx}px`,
        }}
      >
        {/* Top Centered Institutional Header */}
        <div className="text-center space-y-0.5">
          {(t.boardTitle || isInlineEditMode) && !t.labelStyles.boardTitle?.hidden && (
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-600">
              <InlineEditable
                {...editableBindings('boardTitle')}
                value={t.boardTitle}
                placeholder="Optional Board / Authority Header Line"
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateTemplateField?.({ boardTitle: v })}
              />
            </p>
          )}
          <h1
            className="text-lg sm:text-xl font-extrabold uppercase tracking-tight leading-tight"
            style={{ color: t.accentColor, fontFamily: headingFontCss }}
          >
            <InlineEditable
              {...editableBindings('schoolNameOverride')}
              value={resolvedSchoolName}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('schoolNameOverride', v)}
            />
          </h1>
          <p className="text-[11px] font-bold text-slate-800">
            <InlineEditable
              {...editableBindings('schoolMetaOverride')}
              value={boardMetaText}
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('schoolMetaOverride', v)}
            />
          </p>
          <p className="text-[12px] font-bold text-slate-900 pt-0.5">
            <InlineEditable
              {...editableBindings('examTitleOverride')}
              value={
                L.examTitleOverride ||
                `${exam?.title || result.examTitle} - ${exam?.academicYear || result.academicYear}`
              }
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('examTitleOverride', v)}
            />
          </p>
        </div>

        {/* 3-Zone Sub-Header: Serial/ID | Monogram + ACADEMIC TRANSCRIPT | Grading Scale */}
        <div className="grid grid-cols-12 gap-2 items-start pt-0.5">
          <div className="col-span-4 space-y-1 text-[10.5px] pt-1">
            <div>
              <span className="font-bold text-slate-900">
                <InlineEditable
                  {...editableBindings('serialPrefixLabel')}
                  value={L.serialPrefixLabel || 'Serial No.'}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('serialPrefixLabel', v)}
                />{' '}
              </span>
              <span className="font-mono font-semibold text-slate-800">{serialNumberText}</span>
            </div>
            {t.showSystemId && (
              <div>
                <span className="font-bold text-slate-900">
                  <InlineEditable
                    {...editableBindings('studentIdPrefixLabel')}
                    value={L.studentIdPrefixLabel || 'Student ID:'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('studentIdPrefixLabel', v)}
                  />{' '}
                </span>
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {result.systemId}
                </span>
              </div>
            )}
            {t.showStudentPhoto && (
              <div className="pt-1">
                <div className="w-16 h-20 border border-slate-400 bg-transparent overflow-hidden flex items-center justify-center">
                  {effectivePhotoUrl ? (
                    <img
                      src={effectivePhotoUrl}
                      alt={result.studentName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[9px] font-bold text-slate-400 text-center px-1">
                      Photo
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="col-span-4 flex flex-col items-center justify-center text-center space-y-1.5 pt-1">
            {cmsConfig.crestUrl ? (
              <img
                src={cmsConfig.crestUrl}
                alt={cmsConfig.schoolName}
                className="w-auto object-contain"
                style={{ height: `${g.crestHeightPx}px` }}
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="text-[9.5px] italic text-slate-500 py-2">
                [ SCHOOL MONOGRAM / LOGO ]
              </div>
            )}
            <div
              className="border-[1.5px] font-bold uppercase tracking-wide inline-block"
              style={{
                borderColor: t.accentColor,
                color: t.accentColor,
                fontFamily: headingFontCss,
                fontSize: `${g.badgeFontSizePx}px`,
                paddingLeft: `${g.badgePaddingX}px`,
                paddingRight: `${g.badgePaddingX}px`,
                paddingTop: `${g.badgePaddingY}px`,
                paddingBottom: `${g.badgePaddingY}px`,
              }}
            >
              <InlineEditable
                {...editableBindings('headerSubtitle')}
                value={t.headerSubtitle || 'ACADEMIC TRANSCRIPT'}
                isEditMode={isInlineEditMode}
                onCommit={(v) => onUpdateTemplateField?.({ headerSubtitle: v })}
              />
            </div>
          </div>

          <div className="col-span-4 flex justify-end">
            {t.showGradingScale && !isMarksOnly && (
              <table
                className="w-full border-collapse text-center tabular-nums bg-transparent"
                style={{
                  maxWidth: `${g.gradingScaleWidthPx}px`,
                  fontSize: `${g.gradingScaleFontSizePx}px`,
                }}
              >
                <thead>
                  <tr className="bg-[#e6edf5]/70 font-bold text-slate-900">
                    <th
                      className="border border-slate-500 px-1 leading-tight"
                      style={{
                        paddingTop: `${g.gradingScaleCellPadY}px`,
                        paddingBottom: `${g.gradingScaleCellPadY}px`,
                      }}
                    >
                      <InlineEditable
                        {...editableBindings('scaleLetterGradeLabel')}
                        value={L.scaleLetterGradeLabel || 'Letter Grade'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('scaleLetterGradeLabel', v)}
                      />
                    </th>
                    <th
                      className="border border-slate-500 px-1 leading-tight"
                      style={{
                        paddingTop: `${g.gradingScaleCellPadY}px`,
                        paddingBottom: `${g.gradingScaleCellPadY}px`,
                      }}
                    >
                      <InlineEditable
                        {...editableBindings('scaleIntervalLabel')}
                        value={L.scaleIntervalLabel || 'Class Interval (%)'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('scaleIntervalLabel', v)}
                      />
                    </th>
                    <th
                      className="border border-slate-500 px-1 leading-tight"
                      style={{
                        paddingTop: `${g.gradingScaleCellPadY}px`,
                        paddingBottom: `${g.gradingScaleCellPadY}px`,
                      }}
                    >
                      <InlineEditable
                        {...editableBindings('scaleGradePointLabel')}
                        value={L.scaleGradePointLabel || 'Grade Point'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('scaleGradePointLabel', v)}
                      />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['A+', '80 - 100', '5.00'],
                    ['A', '70 - 79', '4.00'],
                    ['A-', '60 - 69', '3.50'],
                    ['B', '50 - 59', '3.00'],
                    ['C', '40 - 49', '2.00'],
                    ['D', '33 - 39', '1.00'],
                    ['F', '00 - 32', '0.00'],
                  ].map(([lg, rng, gp]) => (
                    <tr key={lg} className="text-slate-900">
                      <td
                        className="border border-slate-500 px-1 font-bold"
                        style={{
                          paddingTop: `${g.gradingScaleCellPadY}px`,
                          paddingBottom: `${g.gradingScaleCellPadY}px`,
                        }}
                      >
                        {lg}
                      </td>
                      <td
                        className="border border-slate-500 px-1 font-mono"
                        style={{
                          paddingTop: `${g.gradingScaleCellPadY}px`,
                          paddingBottom: `${g.gradingScaleCellPadY}px`,
                        }}
                      >
                        {rng}
                      </td>
                      <td
                        className="border border-slate-500 px-1 font-mono"
                        style={{
                          paddingTop: `${g.gradingScaleCellPadY}px`,
                          paddingBottom: `${g.gradingScaleCellPadY}px`,
                        }}
                      >
                        {gp}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {renderTextBlocksForPlacement('below-header')}

        {/* Colon-Aligned Student Bio Matrix (or Custom Bio Matrix if enabled) */}
        {t.useCustomBioMatrix && t.bioMatrixRows.length > 0 ? (
          renderCandidateBioCard(true)
        ) : (
          <div
            className="grid gap-x-4 pt-1 pb-0.5"
            style={{
              gridTemplateColumns: `minmax(0, ${bioLeftFr}fr) minmax(0, ${bioRightFr}fr)`,
              fontSize: `${g.bioFontSizePx}px`,
            }}
          >
            <div className="flex flex-col" style={{ rowGap: `${g.bioRowGapPx}px` }}>
              <div className="flex items-baseline gap-1.5">
                <span
                  className="font-bold text-slate-900 shrink-0"
                  style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                >
                  <InlineEditable
                    {...editableBindings('bdNameLabel')}
                    value={L.bdNameLabel || 'Name of Student'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('bdNameLabel', v)}
                  />
                </span>
                <span className="font-bold text-slate-700">:</span>
                <span className="font-bold text-slate-950 uppercase">{result.studentName}</span>
              </div>
              {t.showBanglaName && effectiveBanglaName && (
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-bold text-slate-900 shrink-0"
                    style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                  >
                    Bangla Name
                  </span>
                  <span className="font-bold text-slate-700">:</span>
                  <span className="text-slate-900">{effectiveBanglaName}</span>
                </div>
              )}
              {t.showFatherMother && (
                <>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="font-bold text-slate-900 shrink-0"
                      style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                    >
                      <InlineEditable
                        {...editableBindings('bdFatherLabel')}
                        value={L.bdFatherLabel || "Father's Name"}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('bdFatherLabel', v)}
                      />
                    </span>
                    <span className="font-bold text-slate-700">:</span>
                    <span className="text-slate-900 uppercase">
                      {result.fatherName || '—'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="font-bold text-slate-900 shrink-0"
                      style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                    >
                      <InlineEditable
                        {...editableBindings('bdMotherLabel')}
                        value={L.bdMotherLabel || "Mother's Name"}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('bdMotherLabel', v)}
                      />
                    </span>
                    <span className="font-bold text-slate-700">:</span>
                    <span className="text-slate-900 uppercase">
                      {result.motherName || '—'}
                    </span>
                  </div>
                </>
              )}
              <div className="h-1" />
              {t.showDateOfBirth && (
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-bold text-slate-900 shrink-0"
                    style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                  >
                    <InlineEditable
                      {...editableBindings('bdDobLabel')}
                      value={L.bdDobLabel || 'Date of Birth'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('bdDobLabel', v)}
                    />
                  </span>
                  <span className="font-bold text-slate-700">:</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatDateDDMMYYYY(effectiveDob)}
                  </span>
                </div>
              )}
              {t.showRollReg && (
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-bold text-slate-900 shrink-0"
                    style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                  >
                    <InlineEditable
                      {...editableBindings('bdRegLabel')}
                      value={L.bdRegLabel || 'Registration No.'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('bdRegLabel', v)}
                    />
                  </span>
                  <span className="font-bold text-slate-700">:</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {result.registrationNumber || '—'}
                  </span>
                </div>
              )}
              <div className="flex items-baseline gap-1.5">
                <span
                  className="font-bold text-slate-900 shrink-0"
                  style={{ width: `${g.bioLeftLabelWidthPx}px` }}
                >
                  <InlineEditable
                    {...editableBindings('bdStudentTypeLabel')}
                    value={L.bdStudentTypeLabel || 'Type of Student'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('bdStudentTypeLabel', v)}
                  />
                </span>
                <span className="font-bold text-slate-700">:</span>
                <span className="text-slate-900">{studentTypeValue}</span>
              </div>
            </div>

            <div className="flex flex-col" style={{ rowGap: `${g.bioRowGapPx}px` }}>
              {t.showClassSectionGroup && (
                <>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="font-bold text-slate-900 shrink-0"
                      style={{ width: `${g.bioRightLabelWidthPx}px` }}
                    >
                      <InlineEditable
                        {...editableBindings('bdClassLabel')}
                        value={L.bdClassLabel || 'Class'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('bdClassLabel', v)}
                      />
                    </span>
                    <span className="font-bold text-slate-700">:</span>
                    <span className="text-slate-900 font-semibold">{result.className}</span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="font-bold text-slate-900 shrink-0"
                      style={{ width: `${g.bioRightLabelWidthPx}px` }}
                    >
                      <InlineEditable
                        {...editableBindings('bdSectionLabel')}
                        value={L.bdSectionLabel || 'Section'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('bdSectionLabel', v)}
                      />
                    </span>
                    <span className="font-bold text-slate-700">:</span>
                    <span className="text-slate-900">
                      {hasSectionAvailable ? result.sectionName : 'Common'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="font-bold text-slate-900 shrink-0"
                      style={{ width: `${g.bioRightLabelWidthPx}px` }}
                    >
                      <InlineEditable
                        {...editableBindings('bdGroupLabel')}
                        value={L.bdGroupLabel || 'Group'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('bdGroupLabel', v)}
                      />
                    </span>
                    <span className="font-bold text-slate-700">:</span>
                    <span className="text-slate-900">{result.group}</span>
                  </div>
                </>
              )}
              <div className="h-1" />
              {t.showRollReg && (
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-bold text-slate-900 shrink-0"
                    style={{ width: `${g.bioRightLabelWidthPx}px` }}
                  >
                    <InlineEditable
                      {...editableBindings('bdRollLabel')}
                      value={L.bdRollLabel || 'Roll No.'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('bdRollLabel', v)}
                    />
                  </span>
                  <span className="font-bold text-slate-700">:</span>
                  <span className="font-mono font-bold text-slate-950 tabular-nums">
                    {result.rollNumber}
                  </span>
                </div>
              )}
              <div className="flex items-baseline gap-1.5">
                <span
                  className="font-bold text-slate-900 shrink-0"
                  style={{ width: `${g.bioRightLabelWidthPx}px` }}
                >
                  <InlineEditable
                    {...editableBindings('bdSessionLabel')}
                    value={L.bdSessionLabel || 'Session/Year'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('bdSessionLabel', v)}
                  />
                </span>
                <span className="font-bold text-slate-700">:</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {student?.batchCycle || exam?.academicYear || result.academicYear}
                </span>
              </div>
              {t.showMeritRank && (
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-bold text-slate-900 shrink-0"
                    style={{ width: `${g.bioRightLabelWidthPx}px` }}
                  >
                    <InlineEditable
                      {...editableBindings('bdMeritLabel')}
                      value={L.bdMeritLabel || 'Merit Position'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('bdMeritLabel', v)}
                    />
                  </span>
                  <span className="font-bold text-slate-700">:</span>
                  <span className="font-semibold text-slate-950">{meritPosValue}</span>
                </div>
              )}
              {gridCustomFields.map((field) => (
                <div key={field.id} className="flex items-baseline gap-1.5">
                  <span
                    className="font-bold text-slate-900 shrink-0"
                    style={{ width: `${g.bioRightLabelWidthPx}px` }}
                  >
                    {field.label}
                  </span>
                  <span className="font-bold text-slate-700">:</span>
                  <span className="text-slate-900">
                    {getCustomFieldValue(field.id, field.defaultValue)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {renderTextBlocksForPlacement('above-table')}

        {/* Configurable BD Board Transcript Marks Table */}
        <div className="ms-table-wrap overflow-x-auto md:overflow-visible print:overflow-visible">
          <table
            className="w-full border-collapse border border-slate-500 bg-transparent"
            style={{ fontSize: `${g.tableFontSizePx}px` }}
          >
            <thead>
              <tr className="bg-[#e6edf5]/70 text-slate-950 font-bold text-center">
                {showSl && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.sl) }}
                  >
                    <InlineEditable
                      {...editableBindings('slColLabel')}
                      value={L.slColLabel || 'SL. No.'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('slColLabel', v)}
                    />
                  </th>
                )}
                {showCode && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.code) }}
                  >
                    <InlineEditable
                      {...editableBindings('codeColLabel')}
                      value={L.codeColLabel || 'Sub. Code'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('codeColLabel', v)}
                    />
                  </th>
                )}
                <th
                  className="border border-slate-500 text-left"
                  style={{ ...cellPadStyle, ...colStyle(cw.subject) }}
                >
                  <InlineEditable
                    {...editableBindings('subjectColLabel')}
                    value={L.subjectColLabel || 'Name of Subjects'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('subjectColLabel', v)}
                  />
                </th>
                {showFull && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.full) }}
                  >
                    <InlineEditable
                      {...editableBindings('fullColLabel')}
                      value={L.fullColLabel || 'Full Marks'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('fullColLabel', v)}
                    />
                  </th>
                )}
                {showPass && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.pass) }}
                  >
                    <InlineEditable
                      {...editableBindings('passColLabel')}
                      value={L.passColLabel || 'Pass Marks'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('passColLabel', v)}
                    />
                  </th>
                )}
                {showCqCol && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.cq) }}
                  >
                    <InlineEditable
                      {...editableBindings('cqColLabel')}
                      value={L.cqColLabel || 'CQ / Written'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('cqColLabel', v)}
                    />
                  </th>
                )}
                {showMcqCol && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.mcq) }}
                  >
                    <InlineEditable
                      {...editableBindings('mcqColLabel')}
                      value={L.mcqColLabel || 'MCQ'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('mcqColLabel', v)}
                    />
                  </th>
                )}
                {showPracCol && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.prac) }}
                  >
                    <InlineEditable
                      {...editableBindings('pracColLabel')}
                      value={L.pracColLabel || 'Prac.'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('pracColLabel', v)}
                    />
                  </th>
                )}
                {showConvertedSubtotalCol && (
                  <th
                    className="border border-slate-500 bg-sky-50/70"
                    style={{ ...cellPadStyle, ...colStyle(cw.convertedSubtotal) }}
                  >
                    <InlineEditable
                      {...editableBindings('convertedSubtotalColLabel')}
                      value={convertedSubtotalHeaderLabel}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('convertedSubtotalColLabel', v)}
                    />
                  </th>
                )}
                {ctActive && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.ct) }}
                  >
                    <InlineEditable
                      {...editableBindings('ctColLabel')}
                      value={L.ctColLabel || 'CT'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('ctColLabel', v)}
                    />
                  </th>
                )}
                {customColumns.map((cc) => (
                  <th
                    key={`bd-h-${cc.key}`}
                    className="border border-slate-500 bg-indigo-50/50"
                    style={cellPadStyle}
                  >
                    {cc.label}
                  </th>
                ))}
                <th
                  className="border border-slate-500"
                  style={{ ...cellPadStyle, ...colStyle(cw.total) }}
                >
                  <InlineEditable
                    {...editableBindings('totalColLabel')}
                    value={L.totalColLabel || 'Total Marks'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('totalColLabel', v)}
                  />
                </th>
                {showHighest && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.highest) }}
                  >
                    <InlineEditable
                      {...editableBindings('highestColLabel')}
                      value={L.highestColLabel || 'Highest'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('highestColLabel', v)}
                    />
                  </th>
                )}
                <th
                  className="border border-slate-500"
                  style={{ ...cellPadStyle, ...colStyle(cw.grade) }}
                >
                  <InlineEditable
                    {...editableBindings('gradeColLabel')}
                    value={L.gradeColLabel || 'Letter Grade'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('gradeColLabel', v)}
                  />
                </th>
                {showGp && (
                  <th
                    className="border border-slate-500"
                    style={{ ...cellPadStyle, ...colStyle(cw.gp) }}
                  >
                    <InlineEditable
                      {...editableBindings('gpColLabel')}
                      value={L.gpColLabel || 'Grade Point'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('gpColLabel', v)}
                    />
                  </th>
                )}
                {showCoreAndBonus && (
                  <th
                    className="border border-slate-500 leading-tight"
                    style={{ ...cellPadStyle, ...colStyle(cw.gpaWithoutFourth) }}
                  >
                    <InlineEditable
                      {...editableBindings('gpaWithoutFourthLabel')}
                      value={L.gpaWithoutFourthLabel || 'GPA (without additional subject)'}
                      isEditMode={isInlineEditMode}
                      onCommit={(v) => onUpdateLabel?.('gpaWithoutFourthLabel', v)}
                    />
                  </th>
                )}
                <th
                  className="border border-slate-500"
                  style={{ ...cellPadStyle, ...colStyle(cw.overallGpa) }}
                >
                  <InlineEditable
                    {...editableBindings('overallGpaLabel')}
                    value={L.overallGpaLabel || 'GPA'}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('overallGpaLabel', v)}
                  />
                </th>
              </tr>
            </thead>
            <tbody>
              {coreRows.map((row, rIdx) => (
                <tr key={`bd-core-${row.code}-${rIdx}`} className="text-center text-slate-900">
                  {showSl && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {row.sl}
                    </td>
                  )}
                  {showCode && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {row.code}
                    </td>
                  )}
                  <td
                    className="border border-slate-500 text-left font-medium"
                    style={cellPadStyle}
                  >
                    {row.name}
                  </td>
                  {showFull && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {row.fullMarks}
                    </td>
                  )}
                  {showPass && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {row.passMarks}
                    </td>
                  )}
                  {showCqCol && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {!row.cqOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.cq)}
                    </td>
                  )}
                  {showMcqCol && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {!row.mcqOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.mcq)}
                    </td>
                  )}
                  {showPracCol && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {!row.pracOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.prac)}
                    </td>
                  )}
                  {showConvertedSubtotalCol && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums font-semibold bg-sky-50/40"
                      style={cellPadStyle}
                    >
                      {row.isAbsent ? 'AB' : formatCleanMark(row.writtenConvertedSubtotal)}
                    </td>
                  )}
                  {ctActive && (
                    <td
                      className="border border-slate-500 font-mono tabular-nums"
                      style={cellPadStyle}
                    >
                      {!row.ctOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.ct)}
                    </td>
                  )}
                  {customColumns.map((cc) => {
                    const matched = (row.customComponents || []).find(
                      (c) => c.label.trim().toLowerCase() === cc.key
                    );
                    return (
                      <td
                        key={`bd-c-${cc.key}`}
                        className="border border-slate-500 font-mono tabular-nums bg-indigo-50/20"
                        style={cellPadStyle}
                      >
                        {!matched ? '-' : row.isAbsent ? 'AB' : formatCleanMark(matched.convertedMarks)}
                      </td>
                    );
                  })}

                  {row.showGroupMergedCells && (
                    <>
                      <td
                        rowSpan={row.groupRowSpan}
                        className="border border-slate-500 font-mono tabular-nums font-semibold align-middle"
                        style={cellPadStyle}
                      >
                        {row.isAbsent ? (
                          <span className="text-red-700 font-bold">AB</span>
                        ) : (
                          formatCleanMark(row.totalMarks)
                        )}
                      </td>
                      {showHighest && (
                        <td
                          rowSpan={row.groupRowSpan}
                          className="border border-slate-500 font-mono tabular-nums align-middle text-slate-700"
                          style={cellPadStyle}
                        >
                          {typeof row.highestMarks === 'number' ? row.highestMarks : '—'}
                        </td>
                      )}
                      <td
                        rowSpan={row.groupRowSpan}
                        className={`border border-slate-500 font-bold align-middle ${
                          row.isAbsent || !row.isPassed || row.letterGrade === 'F'
                            ? 'text-red-700'
                            : 'text-slate-950'
                        }`}
                        style={cellPadStyle}
                      >
                        {isMarksOnly
                          ? row.isPassed
                            ? 'Pass'
                            : 'Fail'
                          : row.letterGrade}
                      </td>
                      {showGp && (
                        <td
                          rowSpan={row.groupRowSpan}
                          className="border border-slate-500 font-mono tabular-nums align-middle"
                          style={cellPadStyle}
                        >
                          {isMarksOnly
                            ? '—'
                            : row.isAbsent
                            ? '0.00'
                            : row.gradePoint.toFixed(2)}
                        </td>
                      )}
                    </>
                  )}

                  {rIdx === 0 && (
                    <>
                      {showCoreAndBonus && (
                        <td
                          rowSpan={totalCoreRows}
                          className="border border-slate-500 font-mono tabular-nums font-bold align-middle"
                          style={{ ...cellPadStyle, fontSize: `${g.tableFontSizePx + 1}px` }}
                        >
                          {isMarksOnly ? '—' : result.gpaWithoutFourth.toFixed(2)}
                        </td>
                      )}
                      <td
                        rowSpan={totalBodySpan}
                        className="border border-slate-500 font-mono tabular-nums font-extrabold align-middle"
                        style={{ ...cellPadStyle, fontSize: `${g.tableFontSizePx + 1.5}px` }}
                      >
                        {isMarksOnly ? '—' : result.finalGPA.toFixed(2)}
                      </td>
                    </>
                  )}
                </tr>
              ))}

              {hasAdditionalBand && (
                <>
                  <tr>
                    <td
                      colSpan={leftDataColCount}
                      className="border border-slate-500 text-left font-bold italic text-slate-900"
                      style={cellPadStyle}
                    >
                      <InlineEditable
                        {...editableBindings('additionalSubjectHeader')}
                        value={L.additionalSubjectHeader || 'Additional Subject :'}
                        isEditMode={isInlineEditMode}
                        onCommit={(v) => onUpdateLabel?.('additionalSubjectHeader', v)}
                      />
                    </td>
                    {showCoreAndBonus && (
                      <td
                        className="border border-slate-500 text-center font-bold bg-[#e6edf5]/70 text-slate-950"
                        style={cellPadStyle}
                      >
                        <InlineEditable
                          {...editableBindings('gpAboveTwoLabel')}
                          value={L.gpAboveTwoLabel || 'GP above 2'}
                          isEditMode={isInlineEditMode}
                          onCommit={(v) => onUpdateLabel?.('gpAboveTwoLabel', v)}
                        />
                      </td>
                    )}
                    {totalCoreRows === 0 && (
                      <td
                        rowSpan={1 + fourthRows.length}
                        className="border border-slate-500 font-mono tabular-nums font-extrabold align-middle text-center"
                        style={{ ...cellPadStyle, fontSize: `${g.tableFontSizePx + 1.5}px` }}
                      >
                        {isMarksOnly ? '—' : result.finalGPA.toFixed(2)}
                      </td>
                    )}
                  </tr>

                  {fourthRows.map((row, fIdx) => (
                    <tr
                      key={`bd-fourth-${row.code}-${fIdx}`}
                      className="text-center text-slate-900"
                    >
                      {showSl && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {row.sl}
                        </td>
                      )}
                      {showCode && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {row.code}
                        </td>
                      )}
                      <td
                        className="border border-slate-500 text-left font-medium"
                        style={cellPadStyle}
                      >
                        {row.name}
                      </td>
                      {showFull && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {row.fullMarks}
                        </td>
                      )}
                      {showPass && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {row.passMarks}
                        </td>
                      )}
                      {showCqCol && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {!row.cqOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.cq)}
                        </td>
                      )}
                      {showMcqCol && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {!row.mcqOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.mcq)}
                        </td>
                      )}
                      {showPracCol && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {!row.pracOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.prac)}
                        </td>
                      )}
                      {showConvertedSubtotalCol && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums font-semibold bg-sky-50/40"
                          style={cellPadStyle}
                        >
                          {row.isAbsent ? 'AB' : formatCleanMark(row.writtenConvertedSubtotal)}
                        </td>
                      )}
                      {ctActive && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {!row.ctOn ? '-' : row.isAbsent ? 'AB' : formatCleanMark(row.ct)}
                        </td>
                      )}
                      {customColumns.map((cc) => {
                        const matched = (row.customComponents || []).find(
                          (c) => c.label.trim().toLowerCase() === cc.key
                        );
                        return (
                          <td
                            key={`bd-f-${cc.key}`}
                            className="border border-slate-500 font-mono tabular-nums bg-indigo-50/20"
                            style={cellPadStyle}
                          >
                            {!matched ? '-' : row.isAbsent ? 'AB' : formatCleanMark(matched.convertedMarks)}
                          </td>
                        );
                      })}
                      <td
                        className="border border-slate-500 font-mono tabular-nums font-semibold"
                        style={cellPadStyle}
                      >
                        {row.isAbsent ? (
                          <span className="text-red-700 font-bold">AB</span>
                        ) : (
                          formatCleanMark(row.totalMarks)
                        )}
                      </td>
                      {showHighest && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums text-slate-700"
                          style={cellPadStyle}
                        >
                          {typeof row.highestMarks === 'number' ? row.highestMarks : '—'}
                        </td>
                      )}
                      <td
                        className={`border border-slate-500 font-bold ${
                          row.isAbsent || !row.isPassed || row.letterGrade === 'F'
                            ? 'text-red-700'
                            : 'text-slate-950'
                        }`}
                        style={cellPadStyle}
                      >
                        {isMarksOnly
                          ? row.isPassed
                            ? 'Pass'
                            : 'Fail'
                          : row.letterGrade}
                      </td>
                      {showGp && (
                        <td
                          className="border border-slate-500 font-mono tabular-nums"
                          style={cellPadStyle}
                        >
                          {isMarksOnly
                            ? '—'
                            : row.isAbsent
                            ? '0.00'
                            : row.gradePoint.toFixed(2)}
                        </td>
                      )}
                      {showCoreAndBonus && fIdx === 0 && (
                        <td
                          rowSpan={fourthRows.length}
                          className="border border-slate-500 font-mono tabular-nums font-bold align-middle"
                          style={cellPadStyle}
                        >
                          {isMarksOnly
                            ? '—'
                            : Math.max(0, (row.isAbsent ? 0 : row.gradePoint) - 2).toFixed(2)}
                        </td>
                      )}
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Configurable Horizontal Summary Strip */}
        <div
          className="border border-slate-500 grid divide-x divide-slate-500 font-bold text-slate-900 bg-transparent"
          style={{
            gridTemplateColumns: `repeat(${summaryItems.length}, minmax(0, 1fr))`,
            fontSize: `${g.summaryFontSizePx}px`,
          }}
        >
          {summaryItems.map((box, idx) => (
            <div
              key={idx}
              className="px-2 text-center"
              style={{
                paddingTop: `${g.summaryPadY}px`,
                paddingBottom: `${g.summaryPadY}px`,
              }}
            >
              <span>
                <InlineEditable
                  {...editableBindings(box.labelKey)}
                  value={box.label}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.(box.labelKey, v)}
                />{' '}
              </span>
              <span
                className="font-mono tabular-nums font-extrabold"
                style={box.statusColor ? { color: box.statusColor } : undefined}
              >
                {box.valueLabelKey ? (
                  <InlineEditable
                    {...editableBindings(box.valueLabelKey)}
                    value={box.value}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.(box.valueLabelKey!, v)}
                  />
                ) : (
                  box.value
                )}
              </span>
            </div>
          ))}
        </div>

        {renderTextBlocksForPlacement('below-summary')}
        {renderTextBlocksForPlacement('above-signatures')}

        {footerCustomFields.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[10.5px]">
            {footerCustomFields.map((field) => (
              <div key={field.id}>
                <span className="font-bold text-slate-700">{field.label}: </span>
                <span className="font-semibold text-slate-900">
                  {getCustomFieldValue(field.id, field.defaultValue)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Remarks & Date of Publication (+ Optional QR) */}
        <div
          className="flex items-end justify-between gap-4 text-[11px] text-slate-900"
          style={{ paddingTop: `${g.remarksTopGapPx}px` }}
        >
          <div className="flex-1 space-y-2.5 min-w-0">
            {t.showAttendanceConduct && (
              <div className="flex items-end gap-2">
                <span className="font-bold shrink-0">
                  <InlineEditable
                    {...editableBindings('bdRemarksLabel')}
                    value={L.bdRemarksLabel || "Class Teacher's Remarks:"}
                    isEditMode={isInlineEditMode}
                    onCommit={(v) => onUpdateLabel?.('bdRemarksLabel', v)}
                  />
                </span>
                <div className="flex-1 border-b border-slate-700 pb-0.5 text-[10.5px] italic text-slate-800 min-h-[16px]">
                  {meta.teacherRemark || result.teacherRemarks || ''}
                </div>
              </div>
            )}

            <div className="text-[11px]">
              <span className="font-bold">
                <InlineEditable
                  {...editableBindings('bdPublishDateLabel')}
                  value={L.bdPublishDateLabel || 'Date of Publication of Results:'}
                  isEditMode={isInlineEditMode}
                  onCommit={(v) => onUpdateLabel?.('bdPublishDateLabel', v)}
                />{' '}
              </span>
              <span className="font-mono">{publishDateValue}</span>
            </div>
          </div>

          {t.showQrVerification && (
            <div className="shrink-0 flex items-center gap-2">
              {qrCodeDataUrl ? (
                <img
                  src={qrCodeDataUrl}
                  alt="Verification QR"
                  className="w-12 h-12 border border-slate-400 p-0.5 bg-white/90"
                />
              ) : (
                <div className="w-12 h-12 border border-slate-400 bg-slate-50/70 flex items-center justify-center text-slate-400">
                  <QrCode className="w-5 h-5" />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Dynamic Signatories Row (synced directly with Signers tab) */}
        {signatories.length > 0 ? (
          <div
            className="pb-1 grid gap-4 text-[10.5px] text-center text-slate-950 items-end"
            style={{
              paddingTop: `${g.signatureTopGapPx}px`,
              gridTemplateColumns: `repeat(${Math.min(4, signatories.length)}, minmax(0, 1fr))`,
            }}
          >
            {signatories.map((sig) => {
              const isHeadRole = /headmaster|principal|head\s*of/i.test(
                `${sig.title} ${sig.designation}`
              );
              const showDistinctName =
                Boolean(sig.name?.trim()) &&
                sig.name.trim().toLowerCase() !== sig.title.trim().toLowerCase();
              const subCaption =
                sig.designation?.trim() ||
                (isHeadRole
                  ? `${L.schoolNameOverride || cmsConfig.schoolName} ${L.bdHeadSealSuffix || '& Seal'}`
                  : '');

              return (
                <div key={sig.id} className="flex flex-col items-center">
                  <div
                    className="w-full mx-auto border-b border-slate-800 mb-1 flex items-end justify-center"
                    style={{
                      height: `${g.signatureLineHeightPx}px`,
                      maxWidth: `${g.signatureLineWidthPx}px`,
                    }}
                  >
                    {sig.signatureImgUrl ? (
                      <img
                        src={sig.signatureImgUrl}
                        alt={sig.name || sig.title}
                        referrerPolicy="no-referrer"
                        className="w-auto object-contain mb-0.5"
                        style={{
                          maxHeight: `${Math.max(18, g.signatureLineHeightPx - 4)}px`,
                        }}
                      />
                    ) : showDistinctName && !/guardian|parent/i.test(sig.title) ? (
                      <span className="font-serif italic text-[11px] text-slate-700 pb-0.5 truncate max-w-full">
                        {sig.name}
                      </span>
                    ) : null}
                  </div>
                  <span className="font-bold block leading-tight">{sig.title}</span>
                  {showDistinctName && (sig.signatureImgUrl || subCaption) && (
                    <span className="text-[9.5px] font-semibold text-slate-700 block leading-tight mt-0.5">
                      {sig.name}
                    </span>
                  )}
                  {subCaption && (
                    <span className="text-[9px] font-medium text-slate-600 block leading-tight mt-0.5">
                      {subCaption}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          isInlineEditMode && (
            <div className="pt-4 text-center text-[10px] italic text-slate-500">
              No active signatories enabled. Enable or add signatories in the Signers tab.
            </div>
          )
        )}

        {(L.footerNoteText || isInlineEditMode) && !t.labelStyles.footerNoteText?.hidden && (
          <div className="pt-1 border-t border-slate-300/70 text-center text-[9px] text-slate-600">
            <InlineEditable
              {...editableBindings('footerNoteText')}
              value={L.footerNoteText}
              placeholder="Optional bottom footer note (click to edit)"
              isEditMode={isInlineEditMode}
              onCommit={(v) => onUpdateLabel?.('footerNoteText', v)}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      ref={sheetRef}
      data-orientation={t.orientation}
      data-auto-fit={t.autoFitSinglePage ? 'true' : 'false'}
      style={{
        padding: `${t.pageMarginMm}mm`,
        fontSize: `${Math.round(12 * t.fontScale)}px`,
        fontFamily: bodyFontCss,
      }}
      className={`a4-page-container a4-marksheet-sheet ${
        isLandscape
          ? 'a4-landscape w-full max-w-[1123px]'
          : 'a4-portrait w-full max-w-[794px]'
      } bg-white text-slate-900 shadow-xl ${
        isSimpleTable || t.layoutPreset === 'bd-academic-transcript'
          ? 'rounded-none border-slate-300'
          : 'rounded-2xl border-slate-200'
      } border relative overflow-hidden`}
    >
      {/* Layer 1: Independent Edge-to-Edge Full-Page Background */}
      {pageBgUrl && (
        <img
          src={pageBgUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none z-[1]"
          style={{ opacity: t.pageBackgroundOpacity }}
        />
      )}

      {/* Layer 2: Independent Centered Scaled Watermark Crest Logo */}
      {watermarkLogoUrl && (
        <div
          className={`absolute inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden ${
            t.watermarkBlendMode === 'multiply-overlay'
              ? 'z-[20] mix-blend-multiply'
              : 'z-[2]'
          }`}
        >
          <img
            src={watermarkLogoUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="object-contain"
            style={{
              width: `${t.watermarkScalePercent}%`,
              maxHeight: `${t.watermarkScalePercent}%`,
              opacity: t.watermarkOpacity,
            }}
          />
        </div>
      )}

      {/* Outer Ornamental Frame */}
      <div
        className={`ms-frame-inner ${
          t.layoutPreset === 'bd-academic-transcript' ? 'p-1' : densityPadding
        } ${sectionGap} relative z-[10]`}
        style={frameDynamicStyle}
      >
        {stationeryMode === 'full-design' && t.layoutPreset !== 'bd-academic-transcript' && (
          <BorderFrameDecorations
            borderStyle={t.borderStyle}
            accentColor={t.accentColor}
            borderRadiusPx={t.borderRadiusPx}
          />
        )}

        {t.layoutPreset === 'bd-academic-transcript' ? (
          renderBdAcademicTranscript()
        ) : isLandscape ? (
          <div className="space-y-2.5">
            {/* Top Full-Span Institutional Header */}
            {renderHeaderSection()}
            {renderTextBlocksForPlacement('below-header')}

            {/* Smart 2-Column 8:4 Split Grid */}
            <div className="grid grid-cols-12 gap-3.5 items-start">
              <div className="col-span-8 space-y-2.5 min-w-0">
                {renderCandidateBioCard(true)}
                {renderTextBlocksForPlacement('above-table')}
                {renderTableSection()}
              </div>
              <div className="col-span-4 space-y-2.5 min-w-0">
                {renderGradingScaleCard(true)}
                {renderSummarySection(true)}
                {renderAttendanceSection()}
                {renderTextBlocksForPlacement('below-summary')}
              </div>
            </div>

            {/* Bottom Full-Span Footer Zone */}
            {renderTextBlocksForPlacement('above-signatures')}
            {renderSignaturesSection()}
          </div>
        ) : (
          t.sectionOrder.map((secId) => renderSectionById(secId))
        )}
      </div>
    </div>
  );
}
