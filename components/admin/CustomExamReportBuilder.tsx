'use client';

import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  Download,
  FileDown,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  CMSConfig,
  CustomExamReportConfig,
  Exam,
  ExamResultRecord,
  NamedExamReportPreset,
  Signatory,
} from '@/lib/types';
import { formatDateDDMMYYYY } from '@/lib/academic-helpers';

interface CustomExamReportBuilderProps {
  currentExam: Exam;
  compiledRecords: ExamResultRecord[];
  queriedClass: string;
  queriedSection: string;
  gradingMode: 'gpa' | 'marks-only';
  cmsConfig?: CMSConfig;
  signatories?: Signatory[];
  onSaveReportPresets?: (presets: NamedExamReportPreset[]) => void;
}

interface ColumnDefinition {
  key: string;
  label: string;
  shortLabel: string;
  align: 'left' | 'center' | 'right';
  weight: number; // Relative width weight for PDF layout
}

const STANDARD_COLUMNS: ColumnDefinition[] = [
  { key: 'sl', label: 'SL #', shortLabel: 'SL', align: 'center', weight: 0.55 },
  { key: 'rollNumber', label: 'Roll Number', shortLabel: 'Roll', align: 'center', weight: 0.75 },
  { key: 'systemId', label: 'Student ID', shortLabel: 'Student ID', align: 'left', weight: 1.25 },
  { key: 'studentName', label: 'Student Name', shortLabel: 'Student Name', align: 'left', weight: 2.1 },
  { key: 'fatherName', label: "Father's Name", shortLabel: 'Father Name', align: 'left', weight: 1.8 },
  { key: 'motherName', label: "Mother's Name", shortLabel: 'Mother Name', align: 'left', weight: 1.8 },
  { key: 'className', label: 'Class', shortLabel: 'Class', align: 'center', weight: 0.9 },
  { key: 'group', label: 'Academic Group', shortLabel: 'Group', align: 'center', weight: 1.15 },
  { key: 'sectionName', label: 'Section', shortLabel: 'Section', align: 'center', weight: 0.85 },
  { key: 'registrationNumber', label: 'Board Reg No.', shortLabel: 'Reg No.', align: 'left', weight: 1.2 },
  { key: 'totalMarksObtained', label: 'Obtained Marks', shortLabel: 'Obtained', align: 'center', weight: 0.9 },
  { key: 'totalFullMarks', label: 'Full Marks', shortLabel: 'Full', align: 'center', weight: 0.8 },
  { key: 'totalRatio', label: 'Marks (Obt/Full)', shortLabel: 'Marks', align: 'center', weight: 1.15 },
  { key: 'percentage', label: 'Percentage (%)', shortLabel: '%', align: 'center', weight: 0.8 },
  { key: 'gpaWithoutFourth', label: 'GPA (w/o 4th)', shortLabel: 'Core GPA', align: 'center', weight: 0.9 },
  { key: 'fourthSubjectBonus', label: '4th Sub Bonus', shortLabel: 'Bonus', align: 'center', weight: 0.8 },
  { key: 'finalGPA', label: 'Final GPA', shortLabel: 'GPA', align: 'center', weight: 0.8 },
  { key: 'finalLetterGrade', label: 'Letter Grade', shortLabel: 'Grade', align: 'center', weight: 0.75 },
  { key: 'classRank', label: 'Class Merit Rank', shortLabel: 'Merit', align: 'center', weight: 0.8 },
  { key: 'sectionRank', label: 'Section Merit Rank', shortLabel: 'Sec Rank', align: 'center', weight: 0.85 },
  { key: 'status', label: 'Result Status', shortLabel: 'Status', align: 'center', weight: 0.95 },
  { key: 'failedSubjects', label: 'Failed Subject Names', shortLabel: 'Failed Subjects', align: 'left', weight: 2.3 },
  { key: 'attendance', label: 'Attendance', shortLabel: 'Attendance', align: 'center', weight: 1.0 },
  { key: 'remarks', label: 'Remarks', shortLabel: 'Remarks', align: 'left', weight: 1.5 },
];

const DEFAULT_SELECTED_COLUMNS = [
  'sl',
  'rollNumber',
  'studentName',
  'className',
  'group',
  'sectionName',
  'totalRatio',
  'finalGPA',
  'finalLetterGrade',
  'classRank',
  'status',
];

function createDefaultConfig(isMarksOnly: boolean): CustomExamReportConfig {
  return {
    reportTitle: 'Custom Examination Tabulation Report',
    reportSubtitle: '',
    filterClass: 'ALL',
    filterGroup: 'ALL',
    filterSection: 'ALL',
    statusFilter: 'all',
    sortBy: 'class-group-section-roll',
    topLimit: null,
    selectedColumns: isMarksOnly
      ? DEFAULT_SELECTED_COLUMNS.filter((c) => c !== 'finalGPA' && c !== 'finalLetterGrade')
      : DEFAULT_SELECTED_COLUMNS,
    includeSubjectBreakdownMode: 'marks',
    paperSize: 'a4',
    orientation: 'landscape',
    includeHeader: true,
    includeSignatories: true,
    includeSummaryStrip: true,
  };
}

const BUILTIN_QUICK_PRESETS: Array<{ name: string; description: string; patch: Partial<CustomExamReportConfig> }> = [
  {
    name: 'Top 10 Merit List',
    description: 'Passed students ranked by merit',
    patch: {
      reportTitle: 'Top 10 Merit Position List',
      statusFilter: 'passed',
      sortBy: 'merit',
      topLimit: 10,
      selectedColumns: ['classRank', 'rollNumber', 'studentName', 'className', 'group', 'sectionName', 'totalRatio', 'percentage', 'finalGPA', 'finalLetterGrade'],
      orientation: 'portrait',
    },
  },
  {
    name: 'Failed & Referred Roster',
    description: 'Unsuccessful candidates with failed subject names',
    patch: {
      reportTitle: 'Unsuccessful Candidates & Failed Subject Report',
      statusFilter: 'failed',
      sortBy: 'class-group-section-roll',
      topLimit: null,
      selectedColumns: ['sl', 'className', 'group', 'sectionName', 'rollNumber', 'studentName', 'totalRatio', 'failedSubjects'],
      orientation: 'landscape',
    },
  },
  {
    name: 'Guardian Roll Call Sheet',
    description: 'Student, parent names, ID and result summary',
    patch: {
      reportTitle: 'Examinee Guardian Result Register',
      statusFilter: 'all',
      sortBy: 'class-group-section-roll',
      topLimit: null,
      selectedColumns: ['sl', 'rollNumber', 'systemId', 'studentName', 'fatherName', 'className', 'group', 'sectionName', 'totalRatio', 'finalGPA', 'status'],
      orientation: 'landscape',
    },
  },
];

export default function CustomExamReportBuilder({
  currentExam,
  compiledRecords,
  queriedClass,
  queriedSection,
  gradingMode,
  cmsConfig,
  signatories,
  onSaveReportPresets,
}: CustomExamReportBuilderProps) {
  const isMarksOnly = gradingMode === 'marks-only';
  const [config, setConfig] = useState<CustomExamReportConfig>(() =>
    createDefaultConfig(isMarksOnly)
  );
  const [presetNameInput, setPresetNameInput] = useState('');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [presetFeedback, setPresetFeedback] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const savedPresets = useMemo(
    () => cmsConfig?.customExamReportPresets || [],
    [cmsConfig?.customExamReportPresets]
  );

  // Discover distinct Classes, Groups, Sections & Subjects directly from Tabulation dataset
  const availableClasses = useMemo(
    () =>
      Array.from(new Set(compiledRecords.map((r) => r.className).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [compiledRecords]
  );

  const availableGroups = useMemo(() => {
    const base =
      config.filterClass !== 'ALL'
        ? compiledRecords.filter((r) => r.className === config.filterClass)
        : compiledRecords;
    return Array.from(new Set(base.map((r) => r.group || 'General').filter(Boolean))).sort();
  }, [compiledRecords, config.filterClass]);

  const availableSections = useMemo(() => {
    const base = compiledRecords.filter((r) => {
      if (config.filterClass !== 'ALL' && r.className !== config.filterClass) return false;
      if (config.filterGroup !== 'ALL' && (r.group || 'General') !== config.filterGroup) return false;
      return true;
    });
    return Array.from(new Set(base.map((r) => r.sectionName || 'Common').filter(Boolean))).sort();
  }, [compiledRecords, config.filterClass, config.filterGroup]);

  const datasetSubjects = useMemo(() => {
    const map = new Map<string, { code: string; name: string; order: number }>();
    for (const rec of compiledRecords) {
      if (config.filterClass !== 'ALL' && rec.className !== config.filterClass) continue;
      if (config.filterGroup !== 'ALL' && (rec.group || 'General') !== config.filterGroup) continue;
      if (config.filterSection !== 'ALL' && (rec.sectionName || 'Common') !== config.filterSection) continue;
      for (const s of rec.subjects) {
        if (!map.has(s.subjectCode)) {
          map.set(s.subjectCode, {
            code: s.subjectCode,
            name: s.subjectName,
            order: typeof s.order === 'number' ? s.order : 9999,
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        a.order - b.order ||
        a.code.localeCompare(b.code, undefined, { numeric: true })
    );
  }, [compiledRecords, config.filterClass, config.filterGroup, config.filterSection]);

  // Filter & Sort Tabulation dataset
  const filteredRecords = useMemo(() => {
    const list = compiledRecords.filter((rec) => {
      if (config.filterClass !== 'ALL' && rec.className !== config.filterClass) return false;
      if (config.filterGroup !== 'ALL' && (rec.group || 'General') !== config.filterGroup) {
        return false;
      }
      if (config.filterSection !== 'ALL' && (rec.sectionName || 'Common') !== config.filterSection) {
        return false;
      }
      const isAbsentAll =
        rec.subjects.length === 0 || rec.subjects.every((s) => Boolean(s.isAbsent));
      if (config.statusFilter === 'passed' && !rec.isPassed) return false;
      if (config.statusFilter === 'failed' && rec.isPassed) return false;
      if (config.statusFilter === 'absent' && !isAbsentAll) return false;
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      if (config.sortBy === 'roll') {
        return a.rollNumber - b.rollNumber || a.studentName.localeCompare(b.studentName);
      }
      if (config.sortBy === 'merit') {
        return (
          (a.isPassed ? 0 : 1) - (b.isPassed ? 0 : 1) ||
          (a.classRank || 9999) - (b.classRank || 9999) ||
          b.finalGPA - a.finalGPA ||
          b.totalMarksObtained - a.totalMarksObtained ||
          a.rollNumber - b.rollNumber
        );
      }
      if (config.sortBy === 'marks-desc') {
        return (
          b.totalMarksObtained - a.totalMarksObtained ||
          b.finalGPA - a.finalGPA ||
          a.rollNumber - b.rollNumber
        );
      }
      if (config.sortBy === 'name') {
        return a.studentName.localeCompare(b.studentName) || a.rollNumber - b.rollNumber;
      }
      return (
        a.className.localeCompare(b.className, undefined, { numeric: true }) ||
        (a.group || '').localeCompare(b.group || '') ||
        (a.sectionName || '').localeCompare(b.sectionName || '') ||
        a.rollNumber - b.rollNumber
      );
    });

    if (config.topLimit && config.topLimit > 0) {
      return sorted.slice(0, config.topLimit);
    }
    return sorted;
  }, [compiledRecords, config]);

  // Build effective column definitions from selectedColumns
  const resolvedColumns: ColumnDefinition[] = useMemo(() => {
    const standardMap = new Map(STANDARD_COLUMNS.map((c) => [c.key, c]));
    const subjectMap = new Map(datasetSubjects.map((s) => [`sub:${s.code}`, s]));
    const cols: ColumnDefinition[] = [];

    for (const key of config.selectedColumns) {
      const std = standardMap.get(key);
      if (std) {
        cols.push(std);
        continue;
      }
      const sub = subjectMap.get(key);
      if (sub) {
        cols.push({
          key,
          label: `${sub.name} (${sub.code})`,
          shortLabel: sub.name.length > 14 ? `${sub.name.slice(0, 12)}..` : sub.name,
          align: 'center',
          weight: config.includeSubjectBreakdownMode === 'marks-and-grade' ? 1.15 : 0.85,
        });
      }
    }
    return cols;
  }, [config.selectedColumns, config.includeSubjectBreakdownMode, datasetSubjects]);

  const getCellValue = (rec: ExamResultRecord, rowIdx: number, colKey: string): string => {
    if (colKey.startsWith('sub:')) {
      const code = colKey.slice(4);
      const sub = rec.subjects.find((s) => s.subjectCode === code);
      if (!sub) return '—';
      if (sub.isAbsent) return 'AB';
      if (config.includeSubjectBreakdownMode === 'marks-and-grade' && !isMarksOnly) {
        return `${sub.total} (${sub.letterGrade})`;
      }
      return String(sub.total);
    }

    switch (colKey) {
      case 'sl':
        return String(rowIdx + 1);
      case 'rollNumber':
        return String(rec.rollNumber);
      case 'systemId':
        return rec.systemId || '—';
      case 'studentName':
        return rec.studentName || '—';
      case 'fatherName':
        return rec.fatherName || '—';
      case 'motherName':
        return rec.motherName || '—';
      case 'className':
        return rec.className || '—';
      case 'group':
        return rec.group || 'General';
      case 'sectionName':
        return rec.sectionName || 'Common';
      case 'registrationNumber':
        return rec.registrationNumber || '—';
      case 'totalMarksObtained':
        return String(rec.totalMarksObtained);
      case 'totalFullMarks':
        return String(rec.totalFullMarks);
      case 'totalRatio':
        return `${rec.totalMarksObtained}/${rec.totalFullMarks}`;
      case 'percentage': {
        const pct =
          typeof rec.percentage === 'number'
            ? rec.percentage
            : rec.totalFullMarks > 0
            ? Number(((rec.totalMarksObtained / rec.totalFullMarks) * 100).toFixed(1))
            : 0;
        return `${pct}%`;
      }
      case 'gpaWithoutFourth':
        return isMarksOnly ? '—' : rec.gpaWithoutFourth.toFixed(2);
      case 'fourthSubjectBonus':
        return isMarksOnly ? '—' : rec.fourthSubjectBonus.toFixed(2);
      case 'finalGPA':
        return isMarksOnly ? '—' : rec.finalGPA.toFixed(2);
      case 'finalLetterGrade':
        return isMarksOnly ? '—' : rec.finalLetterGrade || '—';
      case 'classRank':
        return rec.isPassed && rec.classRank ? `#${rec.classRank}` : '—';
      case 'sectionRank':
        return rec.isPassed && rec.sectionRank ? `#${rec.sectionRank}` : '—';
      case 'status':
        return rec.isPassed ? 'PASSED' : 'FAILED';
      case 'failedSubjects': {
        const failed = rec.subjects.filter((s) => !s.isPassed && !s.isFourthSubject);
        if (failed.length > 0) {
          return failed
            .map((s) => `${s.subjectName} (${s.isAbsent ? 'AB' : `${s.total}/${s.fullMarks}`})`)
            .join(', ');
        }
        if (!rec.isPassed && rec.failedSubjectCodes.length > 0) {
          return rec.failedSubjectCodes.join(', ');
        }
        return rec.isPassed ? 'None' : 'Absent/Core';
      }
      case 'attendance':
        return rec.attendanceTotalDays
          ? `${rec.attendancePresent ?? 0}/${rec.attendanceTotalDays}`
          : '—';
      case 'remarks':
        return rec.teacherRemarks || (rec.isPassed ? 'Promoted' : 'Needs Improvement');
      default:
        return '—';
    }
  };

  const toggleColumn = (key: string) => {
    setConfig((prev) => {
      const exists = prev.selectedColumns.includes(key);
      if (exists && prev.selectedColumns.length <= 1) return prev;
      return {
        ...prev,
        selectedColumns: exists
          ? prev.selectedColumns.filter((c) => c !== key)
          : [...prev.selectedColumns, key],
      };
    });
  };

  const moveColumn = (key: string, dir: -1 | 1) => {
    setConfig((prev) => {
      const idx = prev.selectedColumns.indexOf(key);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.selectedColumns.length) return prev;
      const copy = [...prev.selectedColumns];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, selectedColumns: copy };
    });
  };

  const showPresetToast = (msg: string) => {
    setPresetFeedback(msg);
    setTimeout(() => setPresetFeedback(null), 3000);
  };

  const handleSavePreset = (saveAsNew: boolean) => {
    if (!onSaveReportPresets) return;
    const rawName = (presetNameInput || config.reportTitle || '').trim();
    if (!rawName) {
      showPresetToast('Enter a Preset Name or Report Title first.');
      return;
    }
    const now = new Date().toISOString();
    let nextPresets: NamedExamReportPreset[];

    if (!saveAsNew && activePresetId) {
      nextPresets = savedPresets.map((p) =>
        p.id === activePresetId
          ? { ...p, name: rawName, config: { ...config }, updatedAt: now }
          : p
      );
      showPresetToast(`Updated preset "${rawName}".`);
    } else {
      const created: NamedExamReportPreset = {
        id: `rep-preset-${Date.now()}`,
        name: rawName,
        config: { ...config, reportTitle: config.reportTitle.trim() || rawName },
        updatedAt: now,
      };
      nextPresets = [created, ...savedPresets];
      setActivePresetId(created.id);
      setPresetNameInput(created.name);
      showPresetToast(`Saved named report "${rawName}".`);
    }
    onSaveReportPresets(nextPresets);
  };

  const handleLoadPreset = (preset: NamedExamReportPreset) => {
    setActivePresetId(preset.id);
    setPresetNameInput(preset.name);
    setConfig({ ...createDefaultConfig(isMarksOnly), ...preset.config });
    showPresetToast(`Loaded "${preset.name}".`);
  };

  const handleDeletePreset = (id: string) => {
    if (!onSaveReportPresets) return;
    const target = savedPresets.find((p) => p.id === id);
    onSaveReportPresets(savedPresets.filter((p) => p.id !== id));
    if (activePresetId === id) {
      setActivePresetId(null);
      setPresetNameInput('');
    }
    if (target) showPresetToast(`Removed preset "${target.name}".`);
  };

  const handleExportCsv = () => {
    const headers = resolvedColumns.map((c) => c.label);
    const bodyRows = filteredRecords.map((rec, idx) =>
      resolvedColumns.map((col) => getCellValue(rec, idx, col.key))
    );
    const csvLines = [
      headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','),
      ...bodyRows.map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeFile = (config.reportTitle || 'custom_report')
      .toLowerCase()
      .replace(/[^a-z0-9\-_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    a.href = url;
    a.download = `${safeFile || 'custom_report'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const scopeSummaryText = [
    config.filterClass !== 'ALL'
      ? config.filterClass
      : queriedClass === 'ALL'
      ? 'All Classes'
      : queriedClass,
    config.filterGroup !== 'ALL' ? config.filterGroup : null,
    config.filterSection !== 'ALL'
      ? `Section ${config.filterSection}`
      : queriedSection === 'ALL'
      ? 'All Sections'
      : `Section ${queriedSection}`,
    config.statusFilter !== 'all' ? `Status: ${config.statusFilter.toUpperCase()}` : null,
    config.topLimit && config.topLimit > 0 ? `Top ${config.topLimit}` : null,
  ]
    .filter(Boolean)
    .join(' • ');

  const passedInSelection = filteredRecords.filter((r) => r.isPassed).length;
  const failedInSelection = filteredRecords.length - passedInSelection;
  const passPctSelection =
    filteredRecords.length > 0
      ? Number(((passedInSelection / filteredRecords.length) * 100).toFixed(1))
      : 0;

  const enabledSignatories = useMemo(
    () => (signatories ?? currentExam.signatories ?? []).filter((s) => s.enabled),
    [signatories, currentExam.signatories]
  );

  const handleGeneratePdf = () => {
    if (resolvedColumns.length === 0 || filteredRecords.length === 0) return;
    setIsGeneratingPdf(true);
    try {
      const doc = new jsPDF({
        orientation: config.orientation,
        unit: 'mm',
        format: config.paperSize,
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const marginX = 10;
      const marginTop = 10;
      const marginBottom = 12;
      const usableWidth = pageWidth - marginX * 2;
      let cursorY = marginTop;

      const drawInstitutionalHeader = (isFirstPage: boolean) => {
        if (config.includeHeader === false) {
          if (!isFirstPage) return;
        }
        const schoolName = (cmsConfig?.schoolName || 'Academic Institution').toUpperCase();
        const metaLine = [cmsConfig?.address, cmsConfig?.eiin, cmsConfig?.boardCode]
          .filter(Boolean)
          .join(' • ');
        const reportTitle = (config.reportTitle || 'Custom Tabulation Report').trim();
        const examLine = `${currentExam.title} (${currentExam.academicYear}) • ${scopeSummaryText}`;

        if (isFirstPage) {
          if (config.includeHeader !== false) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(13);
            doc.setTextColor(15, 23, 42);
            doc.text(schoolName, pageWidth / 2, cursorY + 4, { align: 'center' });
            cursorY += 5.5;

            if (metaLine) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(7.8);
              doc.setTextColor(71, 85, 105);
              doc.text(metaLine, pageWidth / 2, cursorY + 3, { align: 'center' });
              cursorY += 4.2;
            }
          }

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(11);
          doc.setTextColor(30, 58, 138);
          doc.text(reportTitle, pageWidth / 2, cursorY + 4, { align: 'center' });
          cursorY += 5;

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(51, 65, 85);
          doc.text(examLine, pageWidth / 2, cursorY + 3, { align: 'center' });
          cursorY += 4.2;

          if (config.reportSubtitle?.trim()) {
            doc.setFont('helvetica', 'italic');
            doc.setFontSize(7.8);
            doc.setTextColor(71, 85, 105);
            doc.text(config.reportSubtitle.trim(), pageWidth / 2, cursorY + 3, { align: 'center' });
            cursorY += 4.2;
          }

          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.3);
          doc.line(marginX, cursorY + 1, pageWidth - marginX, cursorY + 1);
          cursorY += 3.5;

          if (config.includeSummaryStrip !== false) {
            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(203, 213, 225);
            doc.rect(marginX, cursorY, usableWidth, 6.5, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(30, 41, 59);
            const summaryLine = `Candidates: ${filteredRecords.length}   |   Passed: ${passedInSelection} (${passPctSelection}%)   |   Failed: ${failedInSelection}   |   Generated: ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`;
            doc.text(summaryLine, marginX + 3, cursorY + 4.3);
            cursorY += 8.5;
          }
        } else {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(51, 65, 85);
          doc.text(`${reportTitle} — ${currentExam.title} (${scopeSummaryText})`, marginX, cursorY + 3.5);
          cursorY += 5.5;
        }
      };

      // Proportional column widths
      const totalWeight = resolvedColumns.reduce((sum, c) => sum + c.weight, 0) || 1;
      const colWidths = resolvedColumns.map((c) => (c.weight / totalWeight) * usableWidth);
      const colFontSize = resolvedColumns.length > 14 ? 6.2 : resolvedColumns.length > 9 ? 7 : 7.8;
      const lineHeight = colFontSize * 0.45 + 1.2;

      const drawTableHeader = () => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(colFontSize);

        // Compute header height
        let maxLines = 1;
        const headerTexts = resolvedColumns.map((col, idx) => {
          const lines = doc.splitTextToSize(col.shortLabel, Math.max(6, colWidths[idx] - 2)) as string[];
          if (lines.length > maxLines) maxLines = lines.length;
          return lines;
        });
        const headerH = Math.max(6.5, maxLines * lineHeight + 2.4);

        if (cursorY + headerH > pageHeight - marginBottom) {
          doc.addPage();
          cursorY = marginTop;
          drawInstitutionalHeader(false);
        }

        doc.setFillColor(30, 41, 59);
        doc.setDrawColor(30, 41, 59);
        doc.rect(marginX, cursorY, usableWidth, headerH, 'F');
        doc.setTextColor(255, 255, 255);

        let curX = marginX;
        resolvedColumns.forEach((col, idx) => {
          const w = colWidths[idx];
          const lines = headerTexts[idx];
          const textX =
            col.align === 'center'
              ? curX + w / 2
              : col.align === 'right'
              ? curX + w - 1.5
              : curX + 1.5;
          const startY = cursorY + (headerH - lines.length * lineHeight) / 2 + lineHeight * 0.72;
          lines.forEach((ln, li) => {
            doc.text(ln, textX, startY + li * lineHeight, { align: col.align });
          });
          curX += w;
        });

        cursorY += headerH;
      };

      drawInstitutionalHeader(true);
      drawTableHeader();

      filteredRecords.forEach((rec, rowIdx) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(colFontSize);

        let maxLines = 1;
        const rowCellLines = resolvedColumns.map((col, idx) => {
          const val = getCellValue(rec, rowIdx, col.key);
          const wrapped = doc.splitTextToSize(val, Math.max(5, colWidths[idx] - 2)) as string[];
          if (wrapped.length > maxLines) maxLines = wrapped.length;
          return wrapped;
        });

        const rowH = Math.max(5.5, maxLines * lineHeight + 2);
        if (cursorY + rowH > pageHeight - marginBottom) {
          doc.addPage();
          cursorY = marginTop;
          drawInstitutionalHeader(false);
          drawTableHeader();
        }

        // Row background zebra
        if (rowIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginX, cursorY, usableWidth, rowH, 'F');
        }

        let curX = marginX;
        resolvedColumns.forEach((col, idx) => {
          const w = colWidths[idx];
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.15);
          doc.rect(curX, cursorY, w, rowH, 'S');

          const isFailedCell =
            (col.key === 'status' && !rec.isPassed) ||
            (col.key === 'failedSubjects' && !rec.isPassed);
          const isPassedCell = col.key === 'status' && rec.isPassed;
          const isBoldCol =
            col.key === 'rollNumber' ||
            col.key === 'studentName' ||
            col.key === 'finalGPA' ||
            col.key === 'status';

          doc.setFont('helvetica', isBoldCol ? 'bold' : 'normal');
          if (isFailedCell) doc.setTextColor(185, 28, 28);
          else if (isPassedCell) doc.setTextColor(4, 120, 87);
          else doc.setTextColor(15, 23, 42);

          const lines = rowCellLines[idx];
          const textX =
            col.align === 'center'
              ? curX + w / 2
              : col.align === 'right'
              ? curX + w - 1.5
              : curX + 1.5;
          const startY = cursorY + 3.4;
          lines.forEach((ln, li) => {
            doc.text(ln, textX, startY + li * lineHeight, { align: col.align });
          });

          curX += w;
        });

        cursorY += rowH;
      });

      // Signatories Footer on last page
      if (config.includeSignatories !== false && enabledSignatories.length > 0) {
        const sigHeight = 20;
        if (cursorY + sigHeight > pageHeight - marginBottom) {
          doc.addPage();
          cursorY = marginTop + 8;
        } else {
          cursorY += 10;
        }
        const sigCount = enabledSignatories.length;
        const slotW = usableWidth / sigCount;
        enabledSignatories.forEach((sig, i) => {
          const centerX = marginX + slotW * i + slotW / 2;
          doc.setDrawColor(51, 65, 85);
          doc.setLineWidth(0.25);
          doc.line(centerX - 18, cursorY + 6, centerX + 18, cursorY + 6);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(15, 23, 42);
          doc.text(sig.title, centerX, cursorY + 9.8, { align: 'center' });
          if (sig.name) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.8);
            doc.setTextColor(100, 116, 139);
            doc.text(sig.name, centerX, cursorY + 13, { align: 'center' });
          }
        });
      }

      // Page numbers on all pages
      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `${config.reportTitle || 'Custom Report'} • Page ${p} of ${totalPages}`,
          pageWidth / 2,
          pageHeight - 5,
          { align: 'center' }
        );
      }

      const safeFilename = (config.reportTitle || 'custom_report')
        .toLowerCase()
        .replace(/[^a-z0-9\-_]+/g, '_')
        .replace(/^_+|_+$/g, '');
      doc.save(`${safeFilename || 'custom_report'}_${currentExam.academicYear}.pdf`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Builder Configuration Panel (hidden during print) */}
      <div className="rounded-2xl bg-white border border-slate-300 p-5 space-y-5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-3">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-primary-container" />
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Custom Tabulation Report Builder &amp; PDF Generator
              </h3>
              <p className="text-[11px] text-on-surface-variant">
                Select records &amp; columns from the Tabulation Sheet, customize your Report Name, save reusable named presets, and generate crisp multi-page PDFs.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActivePresetId(null);
                setPresetNameInput('');
                setConfig(createDefaultConfig(isMarksOnly));
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/25 font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRecords.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer disabled:opacity-45"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={filteredRecords.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer disabled:opacity-45"
            >
              <Printer className="w-3.5 h-3.5" />
              Print View
            </button>
            <button
              type="button"
              onClick={handleGeneratePdf}
              disabled={isGeneratingPdf || filteredRecords.length === 0 || resolvedColumns.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold shadow-xs cursor-pointer disabled:opacity-45"
            >
              <FileDown className="w-3.5 h-3.5" />
              {isGeneratingPdf ? 'Building PDF...' : 'Generate PDF'}
            </button>
          </div>
        </div>

        {/* Named Report Presets Bar */}
        <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant/20 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-on-surface">
              <Bookmark className="w-4 h-4 text-primary-container" />
              <span>Named Report Presets</span>
              {presetFeedback && (
                <span className="ml-2 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                  {presetFeedback}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-on-surface-variant uppercase">
                Quick Templates:
              </span>
              {BUILTIN_QUICK_PRESETS.map((qp) => (
                <button
                  key={qp.name}
                  type="button"
                  onClick={() => {
                    setActivePresetId(null);
                    setConfig((prev) => ({
                      ...prev,
                      ...qp.patch,
                      selectedColumns: qp.patch.selectedColumns || prev.selectedColumns,
                    }));
                    showPresetToast(`Applied "${qp.name}" layout.`);
                  }}
                  title={qp.description}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-primary-fixed/30 border border-outline-variant/30 text-[11px] font-semibold cursor-pointer"
                >
                  {qp.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
            <div className="md:col-span-5">
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="Preset Name (e.g. SSC Science Top 10 Report)"
                className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/30 text-xs font-semibold"
              />
            </div>
            <div className="md:col-span-4 flex flex-wrap gap-1.5">
              {onSaveReportPresets && (
                <>
                  {activePresetId && (
                    <button
                      type="button"
                      onClick={() => handleSavePreset(false)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Update Preset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSavePreset(true)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-secondary hover:bg-secondary/90 text-on-secondary font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save As Named Report
                  </button>
                </>
              )}
            </div>
            <div className="md:col-span-3 text-right font-mono text-[11px] text-on-surface-variant">
              {savedPresets.length} saved preset(s)
            </div>
          </div>

          {savedPresets.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {savedPresets.map((preset) => (
                <div
                  key={preset.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold ${
                    activePresetId === preset.id
                      ? 'bg-primary-fixed/40 border-primary-container text-primary-container'
                      : 'bg-white border-outline-variant/30 text-on-surface'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleLoadPreset(preset)}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>{preset.name}</span>
                  </button>
                  {onSaveReportPresets && (
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(preset.id)}
                      className="text-error/80 hover:text-error p-0.5 cursor-pointer"
                      title="Delete Preset"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Step 1: Report Title & Dataset Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold text-on-surface-variant uppercase mb-1">
              Report Name / PDF Header Title *
            </label>
            <input
              type="text"
              value={config.reportTitle}
              onChange={(e) => setConfig({ ...config, reportTitle: e.target.value })}
              placeholder="e.g. Class 9 Science Half-Yearly Merit Report"
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-on-surface-variant uppercase mb-1">
              Report Subtitle / Note (Optional)
            </label>
            <input
              type="text"
              value={config.reportSubtitle || ''}
              onChange={(e) => setConfig({ ...config, reportSubtitle: e.target.value })}
              placeholder="e.g. Prepared for Academic Council Review"
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-on-surface-variant uppercase mb-1">
              Matched Tabulation Rows
            </label>
            <div className="px-3 py-2 rounded-xl bg-primary-fixed/30 border border-primary-container/25 font-mono font-bold text-primary-container">
              {filteredRecords.length} of {compiledRecords.length} Candidate(s)
            </div>
          </div>

          {/* Dataset Filters */}
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Class</label>
            <select
              value={config.filterClass}
              onChange={(e) =>
                setConfig({
                  ...config,
                  filterClass: e.target.value,
                  filterGroup: 'ALL',
                  filterSection: 'ALL',
                })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="ALL">All Queried ({compiledRecords.length})</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Group</label>
            <select
              value={config.filterGroup}
              onChange={(e) =>
                setConfig({
                  ...config,
                  filterGroup: e.target.value,
                  filterSection: 'ALL',
                })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="ALL">All Groups</option>
              {availableGroups.map((grp) => (
                <option key={grp} value={grp}>
                  {grp}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Section</label>
            <select
              value={config.filterSection}
              onChange={(e) => setConfig({ ...config, filterSection: e.target.value })}
              className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="ALL">All Sections</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'Common' ? 'Combined (Common)' : `Section ${sec}`}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Result Filter
            </label>
            <select
              value={config.statusFilter}
              onChange={(e) =>
                setConfig({
                  ...config,
                  statusFilter: e.target.value as CustomExamReportConfig['statusFilter'],
                })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="all">All Students</option>
              <option value="passed">Passed Only</option>
              <option value="failed">Failed Only</option>
              <option value="absent">All-Absent Only</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Sort By
            </label>
            <select
              value={config.sortBy}
              onChange={(e) =>
                setConfig({
                  ...config,
                  sortBy: e.target.value as CustomExamReportConfig['sortBy'],
                })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="class-group-section-roll">Class / Group / Sec / Roll</option>
              <option value="roll">Roll Number (Asc)</option>
              <option value="merit">Merit Position</option>
              <option value="marks-desc">Highest Marks</option>
              <option value="name">Student Name (A-Z)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Limit Rows (Top N)
            </label>
            <input
              type="number"
              min={0}
              placeholder="All rows"
              value={config.topLimit || ''}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                setConfig({ ...config, topLimit: !n || n <= 0 ? null : n });
              }}
              className="w-full px-2.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
            />
          </div>
        </div>

        {/* Step 2: Select Tabulation Columns & Subject Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-outline-variant/15">
          <div className="lg:col-span-8 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface uppercase tracking-wider text-[11px]">
                  Select Core &amp; Result Columns
                </span>
                <span className="text-[11px] text-on-surface-variant font-mono">
                  {config.selectedColumns.length} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STANDARD_COLUMNS.filter(
                  (col) =>
                    !isMarksOnly ||
                    !['gpaWithoutFourth', 'fourthSubjectBonus', 'finalGPA', 'finalLetterGrade'].includes(
                      col.key
                    )
                ).map((col) => {
                  const active = config.selectedColumns.includes(col.key);
                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => toggleColumn(col.key)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-primary-container text-on-primary border-primary-container'
                          : 'bg-surface-container-low text-on-surface-variant border-outline-variant/30 hover:text-on-surface'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      <span>{col.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {datasetSubjects.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-outline-variant/15">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-on-surface uppercase tracking-wider text-[11px] inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-secondary" />
                    <span>Subject Marks Columns (from Tabulation)</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={config.includeSubjectBreakdownMode || 'marks'}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          includeSubjectBreakdownMode: e.target.value as CustomExamReportConfig['includeSubjectBreakdownMode'],
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px] font-semibold"
                    >
                      <option value="marks">Show Marks Only (e.g. 78)</option>
                      {!isMarksOnly && (
                        <option value="marks-and-grade">Show Marks + Grade (e.g. 78 (A))</option>
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const subKeys = datasetSubjects.map((s) => `sub:${s.code}`);
                        setConfig((prev) => ({
                          ...prev,
                          selectedColumns: Array.from(new Set([...prev.selectedColumns, ...subKeys])),
                        }));
                      }}
                      className="px-2 py-1 rounded-lg bg-secondary/10 text-secondary border border-secondary/25 text-[11px] font-bold cursor-pointer"
                    >
                      + All Subjects
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          selectedColumns: prev.selectedColumns.filter((k) => !k.startsWith('sub:')),
                        }))
                      }
                      className="px-2 py-1 rounded-lg bg-surface-container text-on-surface-variant text-[11px] font-semibold cursor-pointer"
                    >
                      Clear Subjects
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {datasetSubjects.map((sub) => {
                    const key = `sub:${sub.code}`;
                    const active = config.selectedColumns.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleColumn(key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-secondary text-on-secondary border-secondary'
                            : 'bg-surface-container-low text-on-surface-variant border-outline-variant/30 hover:text-on-surface'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        <span>
                          {sub.name} ({sub.code})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Column Order & PDF Layout Settings */}
          <div className="lg:col-span-4 space-y-3 bg-surface-container-low/60 p-3.5 rounded-xl border border-outline-variant/20">
            <span className="font-bold text-on-surface uppercase tracking-wider text-[11px] block">
              Column Order &amp; PDF Page Setup
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                  Paper Size
                </label>
                <select
                  value={config.paperSize}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      paperSize: e.target.value as CustomExamReportConfig['paperSize'],
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-[11px] font-semibold"
                >
                  <option value="a4">A4</option>
                  <option value="legal">Legal</option>
                  <option value="letter">Letter</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-on-surface-variant mb-0.5">
                  Orientation
                </label>
                <select
                  value={config.orientation}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      orientation: e.target.value as CustomExamReportConfig['orientation'],
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-[11px] font-semibold"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={config.includeHeader !== false}
                  onChange={(e) => setConfig({ ...config, includeHeader: e.target.checked })}
                />
                <span>School Header</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={config.includeSummaryStrip !== false}
                  onChange={(e) => setConfig({ ...config, includeSummaryStrip: e.target.checked })}
                />
                <span>KPI Strip</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={config.includeSignatories !== false}
                  onChange={(e) => setConfig({ ...config, includeSignatories: e.target.checked })}
                />
                <span>Signatories</span>
              </label>
            </div>

            <div className="max-h-40 overflow-y-auto space-y-1 pr-1 border-t border-outline-variant/15 pt-2">
              {resolvedColumns.map((col, idx) => (
                <div
                  key={col.key}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white border border-outline-variant/20 text-[11px]"
                >
                  <span className="font-semibold truncate">
                    {idx + 1}. {col.label}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveColumn(col.key, -1)}
                      disabled={idx === 0}
                      className="p-0.5 rounded hover:bg-surface-container disabled:opacity-30 cursor-pointer"
                      title="Move Left"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveColumn(col.key, 1)}
                      disabled={idx === resolvedColumns.length - 1}
                      className="p-0.5 rounded hover:bg-surface-container disabled:opacity-30 cursor-pointer"
                      title="Move Right"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Preview & Printable Sheet */}
      <div className="rounded-2xl bg-white border border-slate-300 p-6 space-y-4 print:border-none print:p-2">
        {config.includeHeader !== false && (
          <div className="border-b-2 border-slate-300 pb-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div className="flex items-center gap-3">
              {cmsConfig?.crestUrl && (
                <img
                  src={cmsConfig.crestUrl}
                  alt={cmsConfig.schoolName || 'School Crest'}
                  className="h-12 w-auto object-contain shrink-0"
                  referrerPolicy="no-referrer"
                />
              )}
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight uppercase">
                  {cmsConfig?.schoolName || 'Academic Institution'}
                </h3>
                {(cmsConfig?.address || cmsConfig?.eiin || cmsConfig?.boardCode) && (
                  <p className="text-[11px] font-mono text-slate-600">
                    {[cmsConfig?.address, cmsConfig?.eiin, cmsConfig?.boardCode]
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                )}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-extrabold uppercase tracking-wider text-primary-container">
                {config.reportTitle || 'Custom Examination Report'}
              </div>
              <div className="text-xs font-semibold text-slate-800">
                {currentExam.title} ({currentExam.academicYear})
              </div>
              <div className="text-[11px] font-mono text-slate-600">{scopeSummaryText}</div>
              {config.reportSubtitle?.trim() && (
                <div className="text-[11px] italic text-slate-500 mt-0.5">
                  {config.reportSubtitle.trim()}
                </div>
              )}
            </div>
          </div>
        )}

        {config.includeSummaryStrip !== false && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 border border-slate-300 bg-slate-50">
              <span className="text-[10px] font-semibold text-slate-600 uppercase block">
                Selected Candidates
              </span>
              <span className="text-base font-bold font-mono tabular-nums">
                {filteredRecords.length}
              </span>
            </div>
            <div className="p-2.5 border border-emerald-300 bg-emerald-50">
              <span className="text-[10px] font-semibold text-emerald-900 uppercase block">
                Passed
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-emerald-900">
                {passedInSelection} ({passPctSelection}%)
              </span>
            </div>
            <div className="p-2.5 border border-red-300 bg-red-50">
              <span className="text-[10px] font-semibold text-red-900 uppercase block">
                Failed
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-red-900">
                {failedInSelection}
              </span>
            </div>
            <div className="p-2.5 border border-slate-300 bg-slate-50 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold text-slate-600 uppercase block">
                  PDF Format
                </span>
                <span className="text-xs font-bold font-mono uppercase">
                  {config.paperSize} • {config.orientation}
                </span>
              </div>
              <button
                type="button"
                onClick={handleGeneratePdf}
                disabled={isGeneratingPdf || filteredRecords.length === 0}
                className="no-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-container text-on-primary text-[11px] font-bold cursor-pointer hover:bg-primary disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>
        )}

        {filteredRecords.length === 0 ? (
          <div className="p-8 border border-dashed border-slate-300 text-center text-slate-600">
            No tabulation records match the selected Class, Group, Section, and Status filters.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-300">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-800 text-white">
                  {resolvedColumns.map((col) => (
                    <th
                      key={col.key}
                      className={`py-2 px-2.5 border border-slate-600 font-bold text-[11px] whitespace-nowrap ${
                        col.align === 'center'
                          ? 'text-center'
                          : col.align === 'right'
                          ? 'text-right'
                          : 'text-left'
                      }`}
                    >
                      {col.shortLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRecords.map((rec, rIdx) => (
                  <tr key={rec.studentId} className={rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    {resolvedColumns.map((col) => {
                      const val = getCellValue(rec, rIdx, col.key);
                      const isFailHighlight =
                        (col.key === 'status' && !rec.isPassed) ||
                        (col.key === 'failedSubjects' && !rec.isPassed);
                      const isPassHighlight = col.key === 'status' && rec.isPassed;
                      return (
                        <td
                          key={col.key}
                          className={`py-1.5 px-2.5 border border-slate-300 text-[11px] ${
                            col.align === 'center'
                              ? 'text-center font-mono tabular-nums'
                              : col.align === 'right'
                              ? 'text-right font-mono tabular-nums'
                              : 'text-left'
                          } ${
                            isFailHighlight
                              ? 'text-red-700 font-bold'
                              : isPassHighlight
                              ? 'text-emerald-800 font-bold'
                              : col.key === 'studentName' || col.key === 'rollNumber'
                              ? 'font-bold text-slate-900'
                              : 'text-slate-800'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {config.includeSignatories !== false && enabledSignatories.length > 0 && (
          <div className="pt-10 pb-2 px-4 flex flex-wrap justify-around items-end gap-6 border-t border-slate-200 mt-4">
            {enabledSignatories.map((sig) => (
              <div key={sig.id} className="text-center min-w-[120px]">
                <div className="w-36 border-b border-slate-900 mb-1 h-8 flex items-end justify-center mx-auto">
                  {sig.signatureImgUrl ? (
                    <img
                      src={sig.signatureImgUrl}
                      alt={sig.name}
                      referrerPolicy="no-referrer"
                      className="max-h-7 w-auto object-contain mb-0.5"
                    />
                  ) : (
                    <span className="font-serif italic text-[11px] text-slate-700">
                      {sig.name}
                    </span>
                  )}
                </div>
                <span className="font-bold text-[10px] block text-slate-900">{sig.title}</span>
                {sig.signatureImgUrl && (
                  <span className="text-[9px] text-slate-500 block">{sig.name}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
