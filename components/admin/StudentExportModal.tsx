'use client';

import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import {
  CalendarCheck,
  CheckSquare,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  Square,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { CMSConfig, InstituteRules, Student } from '@/lib/types';
import { formatDateDDMMYYYY } from '@/lib/academic-helpers';
import BrandCrest from '@/components/common/BrandCrest';

interface StudentExportModalProps {
  students: Student[];
  selectedStudents?: Student[];
  instituteRules: InstituteRules;
  cmsConfig: CMSConfig;
  defaultClassName: string;
  defaultSectionName: string;
  onClose: () => void;
  showToast: (msg: string) => void;
}

interface ExportFieldDef {
  id: string;
  label: string;
  defaultSelected: boolean;
  isTextId?: boolean;
  minWidth?: number;
}

const ALL_EXPORTABLE_FIELDS: ExportFieldDef[] = [
  { id: 'rollNumber', label: 'Class Roll', defaultSelected: true, minWidth: 10 },
  { id: 'systemId', label: 'Student ID', defaultSelected: true, isTextId: true, minWidth: 15 },
  { id: 'fullName', label: 'Name (English)', defaultSelected: true, minWidth: 22 },
  { id: 'banglaName', label: 'Name (Bangla)', defaultSelected: false, minWidth: 22 },
  { id: 'className', label: 'Class', defaultSelected: true, minWidth: 12 },
  { id: 'sectionName', label: 'Section', defaultSelected: true, minWidth: 12 },
  { id: 'group', label: 'Group', defaultSelected: true, minWidth: 14 },
  { id: 'shift', label: 'Shift', defaultSelected: false, minWidth: 10 },
  { id: 'gender', label: 'Gender', defaultSelected: true, minWidth: 10 },
  { id: 'religionGroup', label: 'Religion', defaultSelected: false, minWidth: 12 },
  { id: 'dateOfBirth', label: 'Date of Birth', defaultSelected: true, minWidth: 14 },
  { id: 'birthRegOrNid', label: 'Birth Reg / NID', defaultSelected: false, isTextId: true, minWidth: 20 },
  { id: 'bloodGroup', label: 'Blood Group', defaultSelected: false, minWidth: 10 },
  { id: 'phone', label: 'Primary Mobile', defaultSelected: true, isTextId: true, minWidth: 15 },
  { id: 'registrationNumber', label: 'Board Reg No.', defaultSelected: false, isTextId: true, minWidth: 16 },
  { id: 'fatherName', label: 'Father Name', defaultSelected: true, minWidth: 20 },
  { id: 'fatherPhone', label: 'Father Mobile', defaultSelected: true, isTextId: true, minWidth: 15 },
  { id: 'fatherNid', label: 'Father NID', defaultSelected: false, isTextId: true, minWidth: 20 },
  { id: 'fatherOccupation', label: 'Father Occupation', defaultSelected: false, minWidth: 18 },
  { id: 'motherName', label: 'Mother Name', defaultSelected: true, minWidth: 20 },
  { id: 'motherPhone', label: 'Mother Mobile', defaultSelected: true, isTextId: true, minWidth: 15 },
  { id: 'motherNid', label: 'Mother NID', defaultSelected: false, isTextId: true, minWidth: 20 },
  { id: 'motherOccupation', label: 'Mother Occupation', defaultSelected: false, minWidth: 18 },
  { id: 'guardianName', label: 'Local Guardian', defaultSelected: false, minWidth: 18 },
  { id: 'guardianPhone', label: 'Guardian Mobile', defaultSelected: false, isTextId: true, minWidth: 15 },
  { id: 'presentAddress', label: 'Present Address', defaultSelected: true, minWidth: 28 },
  { id: 'permanentAddress', label: 'Permanent Address', defaultSelected: false, minWidth: 28 },
  { id: 'batchCycle', label: 'Batch / Session', defaultSelected: false, isTextId: true, minWidth: 14 },
  { id: 'status', label: 'Status', defaultSelected: false, minWidth: 12 },
];

function extractStudentFieldValue(stu: Student, fieldId: string): string {
  switch (fieldId) {
    case 'rollNumber':
      return String(stu.rollNumber ?? '');
    case 'systemId':
      return stu.systemId || '';
    case 'fullName':
      return stu.fullName || '';
    case 'banglaName':
      return stu.banglaName || '';
    case 'className':
      return stu.className || '';
    case 'sectionName':
      return stu.sectionName === 'Common' ? 'Combined' : stu.sectionName || '';
    case 'group':
      return stu.group || 'General';
    case 'shift':
      return stu.shift || '';
    case 'gender':
      return stu.gender || '';
    case 'religionGroup':
      return stu.religionGroup || '';
    case 'dateOfBirth':
      return stu.dateOfBirth ? formatDateDDMMYYYY(stu.dateOfBirth) : '';
    case 'birthRegOrNid':
      return stu.birthRegOrNid || '';
    case 'bloodGroup':
      return stu.bloodGroup || '';
    case 'phone':
      return stu.phone || '';
    case 'registrationNumber':
      return stu.registrationNumber || '';
    case 'fatherName':
      return stu.fatherName || '';
    case 'fatherPhone':
      return stu.fatherPhone || '';
    case 'fatherNid':
      return stu.fatherNid || '';
    case 'fatherOccupation':
      return stu.fatherOccupation || '';
    case 'motherName':
      return stu.motherName || '';
    case 'motherPhone':
      return stu.motherPhone || '';
    case 'motherNid':
      return stu.motherNid || '';
    case 'motherOccupation':
      return stu.motherOccupation || '';
    case 'guardianName':
      return stu.guardianName || '';
    case 'guardianPhone':
      return stu.guardianPhone || '';
    case 'presentAddress':
      return stu.presentAddress || stu.address || '';
    case 'permanentAddress':
      return stu.permanentAddress || '';
    case 'batchCycle':
      return stu.batchCycle || '';
    case 'status':
      return stu.status || 'Active';
    default:
      return '';
  }
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSpreadsheetFormula(raw: string): string {
  const s = String(raw ?? '');
  if (!s) return '';
  if (/^[=@\t\r]/.test(s)) return `'${s}`;
  if (/^[+-]/.test(s) && !/^\+?[0-9\s\-()]+$/.test(s)) return `'${s}`;
  return s;
}

function containsNonLatinScript(text: string): boolean {
  return /[^\u0000-\u024F\u2000-\u206F]/.test(text);
}

export default function StudentExportModal({
  students,
  selectedStudents = [],
  instituteRules,
  cmsConfig,
  defaultClassName,
  defaultSectionName,
  onClose,
  showToast,
}: StudentExportModalProps) {
  const hasCheckedStudents = selectedStudents.length > 0;
  const [exportScope, setExportScope] = useState<'checked' | 'all'>(
    hasCheckedStudents ? 'checked' : 'all'
  );
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const portalMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const exportTargetStudents =
    exportScope === 'checked' && hasCheckedStudents ? selectedStudents : students;

  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    ALL_EXPORTABLE_FIELDS.forEach((f) => {
      init[f.id] = f.defaultSelected;
    });
    return init;
  });

  const activeCols = ALL_EXPORTABLE_FIELDS.filter((f) => selectedFields[f.id]);
  const isLandscape = activeCols.length > 6;

  const toggleField = (id: string) => {
    setSelectedFields((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const applyPreset = (preset: 'attendance' | 'guardians' | 'fullbio') => {
    const next: Record<string, boolean> = {};
    ALL_EXPORTABLE_FIELDS.forEach((f) => {
      if (preset === 'attendance') {
        next[f.id] = ['rollNumber', 'systemId', 'fullName', 'className', 'sectionName', 'gender'].includes(f.id);
      } else if (preset === 'guardians') {
        next[f.id] = [
          'rollNumber',
          'fullName',
          'phone',
          'fatherName',
          'fatherPhone',
          'motherName',
          'motherPhone',
          'guardianPhone',
          'presentAddress',
        ].includes(f.id);
      } else {
        next[f.id] = true;
      }
    });
    setSelectedFields(next);
  };

  const buildCohortSummary = () => {
    const uniqueClasses = Array.from(new Set(exportTargetStudents.map((s) => s.className).filter(Boolean)));
    const clsLabel = uniqueClasses.length === 1 ? uniqueClasses[0] : uniqueClasses.length > 1 ? 'Multiple Classes' : defaultClassName;
    const uniqueSections = Array.from(
      new Set(
        exportTargetStudents
          .map((s) => (s.sectionName === 'Common' ? 'Combined' : s.sectionName))
          .filter(Boolean)
      )
    );
    const secLabel = uniqueSections.length === 1 ? uniqueSections[0] : defaultSectionName;
    return `${clsLabel}${secLabel ? ` • ${secLabel}` : ''} • ${exportTargetStudents.length} Students • Session ${instituteRules?.activeAcademicYear || new Date().getFullYear()}`;
  };

  const writeNativeXlsx = (fields: ExportFieldDef[], filePrefix: string) => {
    const schoolTitle = cmsConfig?.schoolName || 'Institute Management System';
    const subTitle = `Student Register Report — ${buildCohortSummary()} (Generated: ${new Date().toLocaleDateString('en-GB')})`;

    const headerLabels = ['SL', ...fields.map((f) => f.label)];
    const aoa: (string | number)[][] = [
      [schoolTitle],
      [subTitle],
      [],
      headerLabels,
    ];

    exportTargetStudents.forEach((stu, idx) => {
      const row: (string | number)[] = [
        idx + 1,
        ...fields.map((f) => {
          const raw = extractStudentFieldValue(stu, f.id);
          if (f.id === 'rollNumber' && raw !== '' && !Number.isNaN(Number(raw))) {
            return Number(raw);
          }
          return sanitizeSpreadsheetFormula(raw);
        }),
      ];
      aoa.push(row);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const lastColIdx = Math.max(0, headerLabels.length - 1);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
    ];

    // Enforce strict text cell format (@) for phone, ID, NID, Birth Reg & Board Reg columns
    exportTargetStudents.forEach((_, rowIdx) => {
      const excelRow = rowIdx + 4;
      fields.forEach((f, fieldIdx) => {
        if (!f.isTextId) return;
        const addr = XLSX.utils.encode_cell({ r: excelRow, c: fieldIdx + 1 });
        const cell = ws[addr];
        if (cell) {
          cell.t = 's';
          cell.z = '@';
          cell.v = String(cell.v ?? '');
        }
      });
    });

    // Auto column widths clamped neatly between 8 and 42 characters
    const colWidths: Array<{ wch: number }> = [{ wch: 6 }];
    fields.forEach((f, idx) => {
      let maxLen = Math.max(f.label.length + 2, f.minWidth || 12);
      for (let r = 4; r < aoa.length; r++) {
        const valStr = String(aoa[r][idx + 1] ?? '');
        if (valStr.length + 2 > maxLen) {
          maxLen = valStr.length + 2;
        }
      }
      colWidths.push({ wch: Math.min(42, Math.max(8, maxLen)) });
    });
    ws['!cols'] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Student Register');
    XLSX.writeFile(wb, `${filePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast(`Downloaded Excel workbook (.xlsx) for ${exportTargetStudents.length} students.`);
  };

  const handleMasterExcelExport = () => {
    writeNativeXlsx(ALL_EXPORTABLE_FIELDS, 'student_register_master');
  };

  const handleSelectedExcelExport = () => {
    if (activeCols.length === 0) {
      showToast('Select at least one column before exporting.');
      return;
    }
    writeNativeXlsx(activeCols, 'student_register_selected');
  };

  const handleWordExport = () => {
    if (activeCols.length === 0) {
      showToast('Select at least one column before exporting Word.');
      return;
    }

    const pageCss = isLandscape
      ? '@page WordSection1 { size: 297mm 210mm; mso-page-orientation: landscape; margin: 12mm; }'
      : '@page WordSection1 { size: 210mm 297mm; margin: 14mm; }';

    const schoolName = escapeHtml(cmsConfig?.schoolName || 'Institute Management System');
    const summaryText = escapeHtml(buildCohortSummary());

    let html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/1999/xlink">
      <head><meta charset="utf-8"><title>Student Register</title>
      <style>
        ${pageCss}
        div.WordSection1 { page: WordSection1; }
        body { font-family: 'Calibri', 'Noto Sans Bengali', Arial, sans-serif; font-size: 10pt; color: #111827; }
        h1 { text-align: center; color: #1e3a8a; margin: 0 0 4px 0; font-size: 16pt; }
        h2 { text-align: center; font-size: 10.5pt; color: #475569; margin: 0 0 14px 0; font-weight: 600; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        thead { display: table-header-group; }
        tr { page-break-inside: avoid; }
        th, td { border: 1px solid #cbd5e1; padding: 5px 7px; font-size: 9pt; text-align: left; vertical-align: top; }
        th { background-color: #f1f5f9; color: #0f172a; font-weight: bold; }
        tr:nth-child(even) td { background-color: #f8fafc; }
      </style></head>
      <body>
        <div class="WordSection1">
          <h1>${schoolName}</h1>
          <h2>${summaryText}</h2>
          <table>
            <thead>
              <tr>
                <th style="width:32px;text-align:center;">SL</th>
                ${activeCols.map((col) => `<th>${escapeHtml(col.label)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
    `;

    exportTargetStudents.forEach((stu, idx) => {
      html += `<tr><td style="text-align:center;">${idx + 1}</td>`;
      activeCols.forEach((col) => {
        const val = extractStudentFieldValue(stu, col.id);
        html += `<td>${escapeHtml(val || '—')}</td>`;
      });
      html += `</tr>`;
    });

    html += `</tbody></table></div></body></html>`;

    const blob = new Blob(['\ufeff' + html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `student_register_${new Date().toISOString().slice(0, 10)}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Downloaded Word document (.doc) for ${exportTargetStudents.length} students.`);
  };

  const handlePrintView = () => {
    if (activeCols.length === 0) {
      showToast('Select at least one column before printing.');
      return;
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  };

  const generateImageBackedPdf = async () => {
    const targetW = isLandscape ? 1123 : 794;
    const targetH = isLandscape ? 794 : 1123;
    const rowsPerPage = isLandscape ? 16 : 24;
    const chunks: Student[][] = [];
    for (let i = 0; i < exportTargetStudents.length; i += rowsPerPage) {
      chunks.push(exportTargetStudents.slice(i, i + rowsPerPage));
    }
    if (chunks.length === 0) chunks.push([]);

    const doc = new jsPDF({
      orientation: isLandscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const mmW = isLandscape ? 297 : 210;
    const mmH = isLandscape ? 210 : 297;

    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.position = 'fixed';
    host.style.left = '-14000px';
    host.style.top = '0';
    host.style.width = `${targetW}px`;
    host.style.backgroundColor = '#ffffff';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '-1';
    document.body.appendChild(host);

    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      for (let pageIdx = 0; pageIdx < chunks.length; pageIdx++) {
        const chunk = chunks[pageIdx];
        const startOffset = pageIdx * rowsPerPage;
        const pageDiv = document.createElement('div');
        pageDiv.style.width = `${targetW}px`;
        pageDiv.style.minHeight = `${targetH}px`;
        pageDiv.style.padding = '32px 34px';
        pageDiv.style.boxSizing = 'border-box';
        pageDiv.style.backgroundColor = '#ffffff';
        pageDiv.style.color = '#0f172a';
        pageDiv.style.fontFamily = "'Noto Sans Bengali', 'Inter', Arial, sans-serif";
        pageDiv.style.display = 'flex';
        pageDiv.style.flexDirection = 'column';
        pageDiv.style.justifyContent = 'space-between';

        const headerHtml = `
          <div>
            <div style="text-align:center;border-bottom:2px solid #1e3a8a;padding-bottom:10px;margin-bottom:12px;">
              <div style="font-size:18px;font-weight:800;color:#1e3a8a;letter-spacing:-0.01em;">
                ${escapeHtml(cmsConfig?.schoolName || 'Institute Management System')}
              </div>
              <div style="font-size:11px;color:#475569;margin-top:2px;">
                ${escapeHtml(cmsConfig?.address || '')}${cmsConfig?.eiin ? ` • EIIN: ${escapeHtml(cmsConfig.eiin)}` : ''}
              </div>
              <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:4px;">
                ${escapeHtml(buildCohortSummary())}
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:${activeCols.length > 8 ? '9px' : '10.5px'};">
              <thead>
                <tr style="background:#f1f5f9;">
                  <th style="border:1px solid #cbd5e1;padding:5px 6px;text-align:center;width:32px;font-weight:700;">SL</th>
                  ${activeCols
                    .map(
                      (c) =>
                        `<th style="border:1px solid #cbd5e1;padding:5px 6px;text-align:left;font-weight:700;">${escapeHtml(c.label)}</th>`
                    )
                    .join('')}
                </tr>
              </thead>
              <tbody>
                ${chunk
                  .map(
                    (stu, rIdx) => `
                  <tr style="background:${rIdx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
                    <td style="border:1px solid #cbd5e1;padding:4.5px 6px;text-align:center;font-weight:600;">${startOffset + rIdx + 1}</td>
                    ${activeCols
                      .map(
                        (col) =>
                          `<td style="border:1px solid #cbd5e1;padding:4.5px 6px;word-break:break-word;">${escapeHtml(extractStudentFieldValue(stu, col.id) || '—')}</td>`
                      )
                      .join('')}
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid #cbd5e1;padding-top:8px;margin-top:12px;font-size:10px;color:#64748b;">
            <span>Generated on ${escapeHtml(new Date().toLocaleDateString('en-GB'))}</span>
            <span>Page ${pageIdx + 1} of ${chunks.length}</span>
          </div>
        `;

        pageDiv.innerHTML = headerHtml;
        host.innerHTML = '';
        host.appendChild(pageDiv);

        const pngDataUrl = await toPng(pageDiv, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: '#ffffff',
          width: targetW,
          height: targetH,
        });

        if (pageIdx > 0) {
          doc.addPage('a4', isLandscape ? 'landscape' : 'portrait');
        }
        doc.addImage(pngDataUrl, 'PNG', 0, 0, mmW, mmH, undefined, 'FAST');
      }

      doc.save(`student_register_${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      if (host.parentNode) {
        host.parentNode.removeChild(host);
      }
    }
  };

  const generateVectorPdf = () => {
    const orientation = isLandscape ? 'landscape' : 'portrait';
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 10;
    const usableW = pageW - margin * 2;
    const slW = 10;
    const colW = (usableW - slW) / Math.max(1, activeCols.length);

    let y = margin;
    let pageNum = 1;

    const drawHeader = () => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(30, 58, 138);
      doc.text(cmsConfig?.schoolName || 'Institute Management System', pageW / 2, y + 4, {
        align: 'center',
      });
      y += 8;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const metaParts = [cmsConfig?.address, cmsConfig?.eiin ? `EIIN: ${cmsConfig.eiin}` : '']
        .filter(Boolean)
        .join(' • ');
      if (metaParts) {
        doc.text(metaParts, pageW / 2, y, { align: 'center' });
        y += 4.5;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(buildCohortSummary(), pageW / 2, y, { align: 'center' });
      y += 4;

      doc.setDrawColor(30, 58, 138);
      doc.setLineWidth(0.4);
      doc.line(margin, y, pageW - margin, y);
      y += 3;
    };

    const drawTableHead = () => {
      const headH = 7;
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, usableW, headH, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(margin, y, slW, headH);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text('SL', margin + slW / 2, y + 4.7, { align: 'center' });

      activeCols.forEach((col, i) => {
        const x = margin + slW + i * colW;
        doc.rect(x, y, colW, headH);
        const label = doc.splitTextToSize(col.label, colW - 2)[0] || col.label;
        doc.text(label, x + 1.5, y + 4.7);
      });
      y += headH;
    };

    const drawFooter = () => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-GB')}`, margin, pageH - 5);
      doc.text(`Page ${pageNum}`, pageW - margin, pageH - 5, { align: 'right' });
    };

    drawHeader();
    drawTableHead();

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    exportTargetStudents.forEach((stu, idx) => {
      const cellLines = activeCols.map((col) => {
        const raw = extractStudentFieldValue(stu, col.id) || '—';
        return doc.splitTextToSize(raw, colW - 2.2) as string[];
      });
      const maxLines = Math.max(1, ...cellLines.map((lines) => lines.length));
      const rowH = Math.max(6, maxLines * 3.4 + 2.6);

      if (y + rowH > pageH - 12) {
        drawFooter();
        doc.addPage('a4', orientation);
        pageNum += 1;
        y = margin;
        drawHeader();
        drawTableHead();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, usableW, rowH, 'F');
      }

      doc.setDrawColor(203, 213, 225);
      doc.setTextColor(15, 23, 42);
      doc.rect(margin, y, slW, rowH);
      doc.text(String(idx + 1), margin + slW / 2, y + 4.2, { align: 'center' });

      activeCols.forEach((_, cIdx) => {
        const x = margin + slW + cIdx * colW;
        doc.rect(x, y, colW, rowH);
        const lines = cellLines[cIdx];
        lines.forEach((line, lIdx) => {
          doc.text(line, x + 1.2, y + 4.0 + lIdx * 3.4);
        });
      });

      y += rowH;
    });

    drawFooter();
    doc.save(`student_register_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleDownloadPdf = async () => {
    if (activeCols.length === 0) {
      showToast('Select at least one column before downloading PDF.');
      return;
    }
    setIsGeneratingPdf(true);
    try {
      const sampleText = [
        cmsConfig?.schoolName || '',
        cmsConfig?.address || '',
        ...activeCols.map((c) => c.label),
        ...exportTargetStudents.slice(0, 120).flatMap((stu) =>
          activeCols.map((c) => extractStudentFieldValue(stu, c.id))
        ),
      ].join(' ');

      if (containsNonLatinScript(sampleText)) {
        await generateImageBackedPdf();
      } else {
        generateVectorPdf();
      }
      showToast(`Downloaded PDF register for ${exportTargetStudents.length} students.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200 no-print">
        <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-6 py-4 border-b border-outline-variant/20 flex items-center justify-between bg-surface-container-low/50">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-on-surface tabular-nums">
                  Split Export Register ({exportTargetStudents.length} Students Ready)
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Native Excel (.xlsx), Landscape-aware Word (.doc), Browser Print Sheet &amp; Direct A4 PDF
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scope & Presets Bar */}
          <div className="px-6 py-4 border-b border-outline-variant/25 bg-surface-container-lowest space-y-3">
            {hasCheckedStudents && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-primary-fixed/30 border border-primary/20">
                <span className="text-xs font-bold text-on-surface">Export Target Scope</span>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setExportScope('checked')}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer tabular-nums ${
                      exportScope === 'checked'
                        ? 'bg-primary text-on-primary shadow-2xs'
                        : 'bg-surface-container-lowest text-on-surface-variant border border-outline-variant/30'
                    }`}
                  >
                    Checked Only ({selectedStudents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope('all')}
                    className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer tabular-nums ${
                      exportScope === 'all'
                        ? 'bg-primary text-on-primary shadow-2xs'
                        : 'bg-surface-container-lowest text-on-surface-variant border border-outline-variant/30'
                    }`}
                  >
                    All Filtered ({students.length})
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
                Quick Column Presets ({activeCols.length} selected{isLandscape ? ' • Landscape' : ' • Portrait'})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset('attendance')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold cursor-pointer border border-outline-variant/30"
                >
                  <CalendarCheck className="w-3.5 h-3.5 text-primary" /> Attendance Sheet
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('guardians')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold cursor-pointer border border-outline-variant/30"
                >
                  <Users className="w-3.5 h-3.5 text-blue-600" /> Guardian Contacts
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('fullbio')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold cursor-pointer border border-outline-variant/30"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" /> Full Bio
                </button>
              </div>
            </div>
          </div>

          {/* Checkbox Grid */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                Select Columns for Selected Excel, Word, Print &amp; PDF Exports
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const none: Record<string, boolean> = {};
                    ALL_EXPORTABLE_FIELDS.forEach((f) => (none[f.id] = false));
                    setSelectedFields(none);
                  }}
                  className="text-xs text-on-surface-variant font-semibold hover:underline cursor-pointer"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const all: Record<string, boolean> = {};
                    ALL_EXPORTABLE_FIELDS.forEach((f) => (all[f.id] = true));
                    setSelectedFields(all);
                  }}
                  className="text-xs text-primary font-bold hover:underline cursor-pointer"
                >
                  Select All ({ALL_EXPORTABLE_FIELDS.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {ALL_EXPORTABLE_FIELDS.map((field) => {
                const isChecked = Boolean(selectedFields[field.id]);
                return (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => toggleField(field.id)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isChecked
                        ? 'bg-primary/5 border-primary/30 text-on-surface font-medium'
                        : 'bg-surface-container-low border-outline-variant/20 text-on-surface-variant hover:bg-surface-container'
                    }`}
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-primary shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-on-surface-variant shrink-0" />
                    )}
                    <span className="text-xs">{field.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-6 py-4 border-t border-outline-variant/20 flex flex-wrap items-center justify-between gap-2.5 bg-surface-container-low/50">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMasterExcelExport}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors"
                title="Download all 29 columns with native text formatting"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Master Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={handleSelectedExcelExport}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors"
                title="Download only the checked columns into native Excel"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Selected Excel (.xlsx)</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleWordExport}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Word (.doc)</span>
              </button>

              <button
                type="button"
                onClick={handlePrintView}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant/30 text-xs font-bold shadow-sm cursor-pointer transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print List</span>
              </button>

              <button
                type="button"
                disabled={isGeneratingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-60 text-on-primary text-xs font-bold shadow-sm cursor-pointer transition-colors"
              >
                {isGeneratingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{isGeneratingPdf ? 'Building PDF...' : 'Download PDF'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Isolated Print Portal (visible only in @media print) */}
      {portalMounted &&
        createPortal(
          <div className="hidden print:block">
            <div className={`a4-register-sheet ${isLandscape ? 'register-landscape' : ''}`}>
              <div className="flex items-center justify-between border-b-2 border-slate-800 pb-2.5 mb-3">
                <div className="flex items-center gap-3">
                  <BrandCrest
                    crestUrl={cmsConfig?.crestUrl}
                    schoolName={cmsConfig?.schoolName || 'Institute'}
                    className="w-11 h-11 rounded-lg object-contain shrink-0"
                  />
                  <div>
                    <h1 className="text-base font-bold text-slate-900 leading-tight">
                      {cmsConfig?.schoolName || 'Institute Management System'}
                    </h1>
                    <p className="text-[11px] text-slate-600">
                      {[cmsConfig?.address, cmsConfig?.eiin ? `EIIN: ${cmsConfig.eiin}` : '']
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-700">
                  <div className="font-bold text-slate-900">Official Student Register</div>
                  <div>{buildCohortSummary()}</div>
                </div>
              </div>

              <table className="w-full border-collapse text-[10px] text-slate-900">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-1.5 py-1 text-center font-bold w-8">
                      SL
                    </th>
                    {activeCols.map((col) => (
                      <th
                        key={col.id}
                        className="border border-slate-300 px-1.5 py-1 text-left font-bold"
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {exportTargetStudents.map((stu, idx) => (
                    <tr key={stu.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-semibold tabular-nums">
                        {idx + 1}
                      </td>
                      {activeCols.map((col) => (
                        <td
                          key={col.id}
                          className={`border border-slate-300 px-1.5 py-1 ${
                            col.isTextId || col.id === 'rollNumber' ? 'font-mono tabular-nums' : ''
                          }`}
                        >
                          {extractStudentFieldValue(stu, col.id) || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-6 pt-3 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600">
                <span>Generated on {new Date().toLocaleDateString('en-GB')}</span>
                <span>
                  {cmsConfig?.principalName || 'Head of Institution'} —{' '}
                  {cmsConfig?.principalDesignation || 'Principal / Headmaster'}
                </span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
