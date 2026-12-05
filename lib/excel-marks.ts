import * as XLSX from 'xlsx';
import { Exam, MarkEntry, Student, Subject } from './types';
import {
  getActiveSubjectCustomComponents,
  isSubjectComponentEnabled,
  resolveSubjectCTConfig,
} from './academic-helpers';

export interface ExcelMarkPreviewRow {
  rowIndex: number;
  systemId: string;
  rollNumber: number;
  studentId: string | null;
  studentName: string;
  isAbsent: boolean;
  ct: number;
  cq: number;
  mcq: number;
  practical: number;
  customMarks: Record<string, number>;
  status: 'ready' | 'unchanged' | 'error';
  message: string;
}

export function downloadSubjectMarksExcelTemplate(params: {
  exam: Exam;
  subject: Subject;
  students: Student[];
  existingMarks: MarkEntry[];
  className: string;
  sectionName: string;
}) {
  const { exam, subject, students, existingMarks, className, sectionName } = params;
  const cqActive = isSubjectComponentEnabled(subject.components.cq);
  const mcqActive = isSubjectComponentEnabled(subject.components.mcq);
  const pracActive = isSubjectComponentEnabled(subject.components.practical);
  const ctConfig = resolveSubjectCTConfig(subject, exam);
  const activeCustom = getActiveSubjectCustomComponents(subject);

  const headers: string[] = ['SystemID', 'Roll', 'StudentName', 'Section', 'Absent(Y/N)'];
  if (ctConfig.enabled) headers.push(`CT (Max ${ctConfig.fullMarks})`);
  if (cqActive) headers.push(`CQ (Max ${subject.components.cq.fullMarks})`);
  if (mcqActive) headers.push(`MCQ (Max ${subject.components.mcq.fullMarks})`);
  if (pracActive) headers.push(`Practical (Max ${subject.components.practical.fullMarks})`);
  for (const c of activeCustom) {
    headers.push(`${c.label} (Max ${c.fullMarks})`);
  }

  const rows = students.map((stu) => {
    const existing = existingMarks.find(
      (m) => m.examId === exam.id && m.studentId === stu.id && m.subjectId === subject.id
    );
    const row: Record<string, string | number> = {
      SystemID: stu.systemId,
      Roll: stu.rollNumber,
      StudentName: stu.fullName,
      Section: stu.sectionName,
      'Absent(Y/N)': existing?.isAbsent ? 'Y' : '',
    };
    if (ctConfig.enabled) {
      row[`CT (Max ${ctConfig.fullMarks})`] =
        existing && !existing.isAbsent && existing.ctMarks !== undefined ? existing.ctMarks : '';
    }
    if (cqActive) {
      row[`CQ (Max ${subject.components.cq.fullMarks})`] =
        existing && !existing.isAbsent ? existing.cqMarks : '';
    }
    if (mcqActive) {
      row[`MCQ (Max ${subject.components.mcq.fullMarks})`] =
        existing && !existing.isAbsent ? existing.mcqMarks : '';
    }
    if (pracActive) {
      row[`Practical (Max ${subject.components.practical.fullMarks})`] =
        existing && !existing.isAbsent ? existing.practicalMarks : '';
    }
    for (const c of activeCustom) {
      row[`${c.label} (Max ${c.fullMarks})`] =
        existing && !existing.isAbsent && existing.customMarks?.[c.id] !== undefined
          ? existing.customMarks[c.id]
          : '';
    }
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  ws['!cols'] = headers.map((h) => ({
    wch: h === 'StudentName' ? 26 : h === 'SystemID' ? 16 : 14,
  }));

  const infoSheet = XLSX.utils.aoa_to_sheet([
    ['Exam Title', exam.title],
    ['Academic Year', exam.academicYear],
    ['Class', className],
    ['Section', sectionName],
    ['Subject', `${subject.name} (${subject.code})`],
    ['Instructions', 'Do not alter SystemID or Roll. Type Y in Absent(Y/N) for absent candidates. Leave blank if pending.'],
  ]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Marks');
  XLSX.utils.book_append_sheet(wb, infoSheet, 'Guide');

  const safeClass = className.replace(/\s+/g, '_');
  const safeSub = subject.code.replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Marks_${safeClass}_${sectionName}_${safeSub}.xlsx`);
}

function findColumnKey(row: Record<string, unknown>, prefixes: string[]): string | undefined {
  const keys = Object.keys(row);
  for (const prefix of prefixes) {
    const exact = keys.find((k) => k.trim().toLowerCase() === prefix.toLowerCase());
    if (exact) return exact;
  }
  for (const prefix of prefixes) {
    const starts = keys.find((k) => k.trim().toLowerCase().startsWith(prefix.toLowerCase()));
    if (starts) return starts;
  }
  return undefined;
}

function parseNumericScore(
  raw: unknown,
  label: string,
  maxMarks: number,
  errors: string[]
): { value: number; hasInput: boolean } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { value: 0, hasInput: false };
  }
  const num = Number(String(raw).trim());
  if (Number.isNaN(num)) {
    errors.push(`${label} ("${String(raw)}") is not numeric`);
    return { value: 0, hasInput: true };
  }
  if (num < 0 || num > maxMarks) {
    errors.push(`${label} (${num}) out of range 0–${maxMarks}`);
    return { value: Math.max(0, Math.min(maxMarks, num)), hasInput: true };
  }
  return { value: Math.round(num * 100) / 100, hasInput: true };
}

export async function parseAndValidateSubjectMarksExcel(params: {
  file: File;
  exam: Exam;
  subject: Subject;
  eligibleStudents: Student[];
  existingMarks: MarkEntry[];
}): Promise<ExcelMarkPreviewRow[]> {
  const { file, exam, subject, eligibleStudents, existingMarks } = params;
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    workbook.SheetNames.find((n) => n.toLowerCase() === 'marks') || workbook.SheetNames[0];
  if (!sheetName) return [];

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], {
    defval: '',
  });

  const cqActive = isSubjectComponentEnabled(subject.components.cq);
  const mcqActive = isSubjectComponentEnabled(subject.components.mcq);
  const pracActive = isSubjectComponentEnabled(subject.components.practical);
  const ctConfig = resolveSubjectCTConfig(subject, exam);
  const activeCustom = getActiveSubjectCustomComponents(subject);

  return rawRows.map((row, idx) => {
    const sysKey = findColumnKey(row, ['SystemID', 'System ID', 'ID']);
    const rollKey = findColumnKey(row, ['Roll', 'RollNo', 'Roll Number']);
    const nameKey = findColumnKey(row, ['StudentName', 'Student Name', 'Name']);
    const absentKey = findColumnKey(row, ['Absent', 'AB']);

    const sysId = sysKey ? String(row[sysKey] || '').trim() : '';
    const rollRaw = rollKey ? Number(String(row[rollKey] || '').trim()) : NaN;
    const rawName = nameKey ? String(row[nameKey] || '').trim() : '';
    const absentRaw = absentKey ? String(row[absentKey] || '').trim().toUpperCase() : '';
    const isAbsent = absentRaw === 'Y' || absentRaw === 'YES' || absentRaw === 'AB' || absentRaw === 'TRUE' || absentRaw === '1';

    const matchedStudent =
      (sysId
        ? eligibleStudents.find(
            (s) => s.systemId.trim().toLowerCase() === sysId.toLowerCase()
          )
        : undefined) ||
      (!Number.isNaN(rollRaw)
        ? eligibleStudents.find((s) => s.rollNumber === rollRaw)
        : undefined);

    if (!matchedStudent) {
      return {
        rowIndex: idx + 2,
        systemId: sysId || '—',
        rollNumber: Number.isNaN(rollRaw) ? 0 : rollRaw,
        studentId: null,
        studentName: rawName || 'Unknown Student',
        isAbsent: false,
        ct: 0,
        cq: 0,
        mcq: 0,
        practical: 0,
        customMarks: {},
        status: 'error',
        message: 'Student ID or Roll not found in queried Class/Section cohort',
      };
    }

    const errors: string[] = [];
    const ctKey = ctConfig.enabled ? findColumnKey(row, ['CT']) : undefined;
    const cqKey = cqActive ? findColumnKey(row, ['CQ', 'Theory', 'Written']) : undefined;
    const mcqKey = mcqActive ? findColumnKey(row, ['MCQ', 'Objective']) : undefined;
    const pracKey = pracActive ? findColumnKey(row, ['Practical', 'Prac']) : undefined;

    const ctParsed = ctKey
      ? parseNumericScore(row[ctKey], 'CT', ctConfig.fullMarks, errors)
      : { value: 0, hasInput: false };
    const cqParsed = cqKey
      ? parseNumericScore(row[cqKey], 'CQ', subject.components.cq.fullMarks, errors)
      : { value: 0, hasInput: false };
    const mcqParsed = mcqKey
      ? parseNumericScore(row[mcqKey], 'MCQ', subject.components.mcq.fullMarks, errors)
      : { value: 0, hasInput: false };
    const pracParsed = pracKey
      ? parseNumericScore(
          row[pracKey],
          'Practical',
          subject.components.practical.fullMarks,
          errors
        )
      : { value: 0, hasInput: false };

    const customMarks: Record<string, number> = {};
    let hasCustomInput = false;
    for (const c of activeCustom) {
      const cKey = findColumnKey(row, [c.label]);
      if (cKey) {
        const cParsed = parseNumericScore(row[cKey], c.label, c.fullMarks, errors);
        customMarks[c.id] = cParsed.value;
        if (cParsed.hasInput) hasCustomInput = true;
      }
    }

    const existing = existingMarks.find(
      (m) =>
        m.examId === exam.id &&
        m.studentId === matchedStudent.id &&
        m.subjectId === subject.id
    );

    const anyNumericInput =
      ctParsed.hasInput ||
      cqParsed.hasInput ||
      mcqParsed.hasInput ||
      pracParsed.hasInput ||
      hasCustomInput;

    if (errors.length > 0) {
      return {
        rowIndex: idx + 2,
        systemId: matchedStudent.systemId,
        rollNumber: matchedStudent.rollNumber,
        studentId: matchedStudent.id,
        studentName: matchedStudent.fullName,
        isAbsent,
        ct: ctParsed.value,
        cq: cqParsed.value,
        mcq: mcqParsed.value,
        practical: pracParsed.value,
        customMarks,
        status: 'error',
        message: errors.join('; '),
      };
    }

    if (!isAbsent && !anyNumericInput) {
      return {
        rowIndex: idx + 2,
        systemId: matchedStudent.systemId,
        rollNumber: matchedStudent.rollNumber,
        studentId: matchedStudent.id,
        studentName: matchedStudent.fullName,
        isAbsent: false,
        ct: existing?.ctMarks || 0,
        cq: existing?.cqMarks || 0,
        mcq: existing?.mcqMarks || 0,
        practical: existing?.practicalMarks || 0,
        customMarks: existing?.customMarks || {},
        status: 'unchanged',
        message: 'Blank row — skipped',
      };
    }

    const isSameAsExisting =
      existing &&
      Boolean(existing.isAbsent) === isAbsent &&
      (isAbsent ||
        ((!ctConfig.enabled || (existing.ctMarks ?? 0) === ctParsed.value) &&
          (!cqActive || existing.cqMarks === cqParsed.value) &&
          (!mcqActive || existing.mcqMarks === mcqParsed.value) &&
          (!pracActive || existing.practicalMarks === pracParsed.value) &&
          activeCustom.every(
            (c) => (existing.customMarks?.[c.id] ?? 0) === (customMarks[c.id] ?? 0)
          )));

    return {
      rowIndex: idx + 2,
      systemId: matchedStudent.systemId,
      rollNumber: matchedStudent.rollNumber,
      studentId: matchedStudent.id,
      studentName: matchedStudent.fullName,
      isAbsent,
      ct: isAbsent ? 0 : ctParsed.value,
      cq: isAbsent ? 0 : cqParsed.value,
      mcq: isAbsent ? 0 : mcqParsed.value,
      practical: isAbsent ? 0 : pracParsed.value,
      customMarks: isAbsent ? {} : customMarks,
      status: isSameAsExisting ? 'unchanged' : 'ready',
      message: isSameAsExisting
        ? 'No change'
        : isAbsent
        ? 'Mark as Absent (AB)'
        : existing
        ? 'Will update saved marks'
        : 'New score ready',
    };
  });
}
