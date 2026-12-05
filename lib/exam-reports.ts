import {
  Exam,
  ExamResultRecord,
  MarkEntry,
  ResultSubjectBreakdown,
  Student,
  Subject,
  Teacher,
} from './types';
import {
  compileStudentExamRecord,
  computeClassAndSectionMeritRanks,
} from './grading-engine';
import { subjectAppliesToStudent } from './academic-helpers';

export interface SubjectBellCurveRow {
  subjectCode: string;
  subjectName: string;
  appeared: number;
  passed: number;
  failed: number;
  absent: number;
  passPercent: number;
  highest: number;
  average: number;
  grades: {
    'A+': number;
    A: number;
    'A-': number;
    B: number;
    C: number;
    D: number;
    F: number;
  };
}

export interface FailureGroupBucket {
  subjectCode: string;
  subjectName: string;
  failedStudents: Array<{
    studentId: string;
    systemId: string;
    rollNumber: number;
    studentName: string;
    className: string;
    group: string;
    sectionName: string;
    obtained: number;
    fullMarks: number;
    isAbsent: boolean;
  }>;
}

export interface StudentFailureSummary {
  studentId: string;
  systemId: string;
  rollNumber: number;
  studentName: string;
  className: string;
  group: string;
  sectionName: string;
  failCount: number;
  failedSubjects: Array<{
    code: string;
    name: string;
    obtained: number;
    fullMarks: number;
    isAbsent: boolean;
  }>;
  totalObtained: number;
  totalFullMarks: number;
}

export interface FailureCohortBucket {
  cohortKey: string;
  className: string;
  group: string;
  sectionName: string;
  students: StudentFailureSummary[];
}

export interface ComponentBreakdownRow {
  subjectCode: string;
  subjectName: string;
  candidates: number;
  ctAvg: number | null;
  ctFull: number;
  cqAvg: number | null;
  cqFull: number;
  cqPassRate: number | null;
  mcqAvg: number | null;
  mcqFull: number;
  mcqPassRate: number | null;
  pracAvg: number | null;
  pracFull: number;
  pracPassRate: number | null;
  totalAvg: number;
  totalFull: number;
}

export interface LongitudinalStudentRow {
  student: Student;
  examSnapshots: Array<{
    examId: string;
    examTitle: string;
    term: string;
    totalObtained: number;
    totalFull: number;
    percentage: number;
    finalGPA: number;
    finalGrade: string;
    isPassed: boolean;
    attendancePresent?: number;
    attendanceTotalDays?: number;
  }>;
  trendDeltaPercent: number;
  overallAveragePercent: number;
}

export interface BoardClearanceRow {
  student: Student;
  registrationNumber: string;
  totalObtained: number;
  totalFull: number;
  percentage: number;
  finalGPA: number;
  finalGrade: string;
  isPassed: boolean;
  attendancePercent: number;
  attendancePresent: number;
  attendanceTotal: number;
  clearanceStatus: 'Cleared' | 'Hold (Academic)' | 'Hold (Attendance)' | 'Incomplete Reg';
  notes: string;
}

export interface MissingAndAbsentSubjectRow {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  inspectorName: string;
  deadline: string;
  totalEligible: number;
  enteredCount: number;
  absentCount: number;
  missingCount: number;
  sentCount: number;
  absentStudents: Array<{ rollNumber: number; fullName: string; systemId: string }>;
  missingStudents: Array<{ rollNumber: number; fullName: string; systemId: string }>;
}

export function buildSubjectBellCurveReport(
  records: ExamResultRecord[]
): SubjectBellCurveRow[] {
  const map = new Map<
    string,
    {
      name: string;
      rows: ResultSubjectBreakdown[];
    }
  >();

  for (const rec of records) {
    for (const sub of rec.subjects) {
      const existing = map.get(sub.subjectCode);
      if (existing) {
        existing.rows.push(sub);
      } else {
        map.set(sub.subjectCode, { name: sub.subjectName, rows: [sub] });
      }
    }
  }

  return Array.from(map.entries()).map(([subjectCode, data]) => {
    const grades = { 'A+': 0, A: 0, 'A-': 0, B: 0, C: 0, D: 0, F: 0 };
    let passed = 0;
    let failed = 0;
    let absent = 0;
    let highest = 0;
    let sum = 0;

    for (const row of data.rows) {
      if (row.isAbsent) absent++;
      if (row.isPassed) passed++;
      else failed++;
      if (row.total > highest) highest = row.total;
      sum += row.total;
      const g = row.letterGrade as keyof typeof grades;
      if (g in grades) grades[g]++;
      else if (!row.isPassed) grades.F++;
    }

    const appeared = data.rows.length;
    return {
      subjectCode,
      subjectName: data.name,
      appeared,
      passed,
      failed,
      absent,
      passPercent: appeared > 0 ? Math.round((passed / appeared) * 100) : 0,
      highest,
      average: appeared > 0 ? Number((sum / appeared).toFixed(1)) : 0,
      grades,
    };
  });
}

export function buildFailureAnalysisReport(records: ExamResultRecord[]): {
  byStudent: StudentFailureSummary[];
  byCohort: FailureCohortBucket[];
  bySubject: FailureGroupBucket[];
  tierCounts: { oneSubject: number; twoSubjects: number; threeOrMore: number };
} {
  const byStudent: StudentFailureSummary[] = [];
  const subjectMap = new Map<string, FailureGroupBucket>();
  const cohortMap = new Map<string, FailureCohortBucket>();
  let oneSubject = 0;
  let twoSubjects = 0;
  let threeOrMore = 0;

  for (const rec of records) {
    const failedSubs = rec.subjects.filter((s) => !s.isPassed && !s.isFourthSubject);
    if (failedSubs.length === 0 && rec.isPassed) continue;

    const failCount = failedSubs.length > 0 ? failedSubs.length : rec.failedSubjectCodes.length || 1;
    if (failCount === 1) oneSubject++;
    else if (failCount === 2) twoSubjects++;
    else threeOrMore++;

    const groupVal = rec.group || 'General';
    const sectionVal = rec.sectionName || 'Common';

    const summaryItem: StudentFailureSummary = {
      studentId: rec.studentId,
      systemId: rec.systemId,
      rollNumber: rec.rollNumber,
      studentName: rec.studentName,
      className: rec.className,
      group: groupVal,
      sectionName: sectionVal,
      failCount,
      failedSubjects: failedSubs.map((s) => ({
        code: s.subjectCode,
        name: s.subjectName,
        obtained: s.total,
        fullMarks: s.fullMarks,
        isAbsent: Boolean(s.isAbsent),
      })),
      totalObtained: rec.totalMarksObtained,
      totalFullMarks: rec.totalFullMarks,
    };

    byStudent.push(summaryItem);

    const cohortKey = `${rec.className}::${groupVal}::${sectionVal}`;
    const cohortBucket = cohortMap.get(cohortKey) || {
      cohortKey,
      className: rec.className,
      group: groupVal,
      sectionName: sectionVal,
      students: [],
    };
    cohortBucket.students.push(summaryItem);
    cohortMap.set(cohortKey, cohortBucket);

    for (const s of failedSubs) {
      const bucket = subjectMap.get(s.subjectCode) || {
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        failedStudents: [],
      };
      bucket.failedStudents.push({
        studentId: rec.studentId,
        systemId: rec.systemId,
        rollNumber: rec.rollNumber,
        studentName: rec.studentName,
        className: rec.className,
        group: groupVal,
        sectionName: sectionVal,
        obtained: s.total,
        fullMarks: s.fullMarks,
        isAbsent: Boolean(s.isAbsent),
      });
      subjectMap.set(s.subjectCode, bucket);
    }
  }

  const compareCohortAndRoll = (a: StudentFailureSummary, b: StudentFailureSummary) =>
    a.className.localeCompare(b.className, undefined, { numeric: true }) ||
    a.group.localeCompare(b.group) ||
    a.sectionName.localeCompare(b.sectionName) ||
    a.rollNumber - b.rollNumber;

  byStudent.sort(compareCohortAndRoll);

  const byCohort = Array.from(cohortMap.values())
    .map((bucket) => ({
      ...bucket,
      students: [...bucket.students].sort((a, b) => a.rollNumber - b.rollNumber),
    }))
    .sort(
      (a, b) =>
        a.className.localeCompare(b.className, undefined, { numeric: true }) ||
        a.group.localeCompare(b.group) ||
        a.sectionName.localeCompare(b.sectionName)
    );

  const bySubject = Array.from(subjectMap.values()).sort(
    (a, b) => b.failedStudents.length - a.failedStudents.length
  );

  return {
    byStudent,
    byCohort,
    bySubject,
    tierCounts: { oneSubject, twoSubjects, threeOrMore },
  };
}

export function buildComponentBreakdownReport(
  records: ExamResultRecord[]
): ComponentBreakdownRow[] {
  const map = new Map<string, { name: string; rows: ResultSubjectBreakdown[] }>();
  for (const rec of records) {
    for (const s of rec.subjects) {
      const entry = map.get(s.subjectCode) || { name: s.subjectName, rows: [] };
      entry.rows.push(s);
      map.set(s.subjectCode, entry);
    }
  }

  return Array.from(map.entries()).map(([subjectCode, { name, rows }]) => {
    const count = Math.max(1, rows.length);
    const hasCt = rows.some((r) => r.ctEnabled || r.ct !== undefined);
    const hasCq = rows.some((r) => r.cqEnabled !== false && (r.cqFull ?? 0) > 0);
    const hasMcq = rows.some((r) => r.mcqEnabled && (r.mcqFull ?? 0) > 0);
    const hasPrac = rows.some((r) => r.practicalEnabled && (r.practicalFull ?? 0) > 0);

    const ctFull = rows[0]?.ctFull || 0;
    const cqFull = rows[0]?.cqFull || 0;
    const mcqFull = rows[0]?.mcqFull || 0;
    const pracFull = rows[0]?.practicalFull || 0;
    const totalFull = rows[0]?.fullMarks || 100;

    const avg = (vals: number[]) =>
      Number((vals.reduce((a, b) => a + b, 0) / count).toFixed(1));

    const cqPassed = rows.filter((r) => !r.isAbsent && r.cq >= r.cqPass).length;
    const mcqPassed = rows.filter((r) => !r.isAbsent && r.mcq >= r.mcqPass).length;
    const pracPassed = rows.filter((r) => !r.isAbsent && r.practical >= r.practicalPass).length;

    return {
      subjectCode,
      subjectName: name,
      candidates: rows.length,
      ctAvg: hasCt ? avg(rows.map((r) => r.ct || 0)) : null,
      ctFull,
      cqAvg: hasCq ? avg(rows.map((r) => r.cq)) : null,
      cqFull,
      cqPassRate: hasCq ? Math.round((cqPassed / count) * 100) : null,
      mcqAvg: hasMcq ? avg(rows.map((r) => r.mcq)) : null,
      mcqFull,
      mcqPassRate: hasMcq ? Math.round((mcqPassed / count) * 100) : null,
      pracAvg: hasPrac ? avg(rows.map((r) => r.practical)) : null,
      pracFull,
      pracPassRate: hasPrac ? Math.round((pracPassed / count) * 100) : null,
      totalAvg: avg(rows.map((r) => r.total)),
      totalFull,
    };
  });
}

export function buildLongitudinalProgressReport(
  cohortStudents: Student[],
  exams: Exam[],
  subjects: Subject[],
  markEntries: MarkEntry[],
  options: {
    combinePairedPapers: boolean;
    pairedPaperPassPolicy: 'combined' | 'individual-paper';
    gradingMode?: 'gpa' | 'marks-only';
  }
): LongitudinalStudentRow[] {
  const orderedExams = [...exams];
  return cohortStudents.map((stu) => {
    const examSnapshots = orderedExams.map((ex) => {
      const sentMarks = markEntries.filter((m) => m.examId === ex.id && m.isSentToTabulation);
      const sourceMarks =
        sentMarks.length > 0 ? sentMarks : markEntries.filter((m) => m.examId === ex.id);
      const saved = ex.savedTabulation?.records.find((r) => r.studentId === stu.id);
      const compiled =
        saved ||
        compileStudentExamRecord(stu, ex, subjects, sourceMarks, {
          combinePairedPapers: options.combinePairedPapers,
          pairedPaperPassPolicy: options.pairedPaperPassPolicy,
          gradingMode: options.gradingMode,
        });

      const pct =
        compiled.totalFullMarks > 0
          ? Number(((compiled.totalMarksObtained / compiled.totalFullMarks) * 100).toFixed(1))
          : 0;
      const meta = ex.studentMarksheetMeta?.[stu.id];
      return {
        examId: ex.id,
        examTitle: ex.title,
        term: ex.term,
        totalObtained: compiled.totalMarksObtained,
        totalFull: compiled.totalFullMarks,
        percentage: pct,
        finalGPA: compiled.finalGPA,
        finalGrade: compiled.finalLetterGrade,
        isPassed: compiled.isPassed,
        attendancePresent: meta?.daysPresent ?? compiled.attendancePresent,
        attendanceTotalDays:
          meta?.workingDays ??
          ex.marksheetTemplate?.defaultWorkingDays ??
          compiled.attendanceTotalDays,
      };
    });

    const firstPct = examSnapshots[0]?.percentage ?? 0;
    const lastPct = examSnapshots[examSnapshots.length - 1]?.percentage ?? 0;
    const avgPct =
      examSnapshots.length > 0
        ? Number(
            (
              examSnapshots.reduce((s, item) => s + item.percentage, 0) /
              examSnapshots.length
            ).toFixed(1)
          )
        : 0;

    return {
      student: stu,
      examSnapshots,
      trendDeltaPercent: Number((lastPct - firstPct).toFixed(1)),
      overallAveragePercent: avgPct,
    };
  });
}

export function buildBoardClearanceReport(
  records: ExamResultRecord[],
  students: Student[],
  exam: Exam,
  minAttendancePercent: number = 75
): BoardClearanceRow[] {
  const ranked = computeClassAndSectionMeritRanks(records);
  return ranked.map((rec) => {
    const stu = students.find((s) => s.id === rec.studentId);
    const meta = exam.studentMarksheetMeta?.[rec.studentId];
    const totalDays =
      meta?.workingDays ?? exam.marksheetTemplate?.defaultWorkingDays ?? rec.attendanceTotalDays ?? 180;
    const presentDays = meta?.daysPresent ?? rec.attendancePresent ?? totalDays;
    const attPct = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 100;
    const pct =
      rec.totalFullMarks > 0
        ? Number(((rec.totalMarksObtained / rec.totalFullMarks) * 100).toFixed(1))
        : 0;
    const regNo = (stu?.registrationNumber || rec.registrationNumber || '').trim();

    let clearanceStatus: BoardClearanceRow['clearanceStatus'] = 'Cleared';
    let notes = 'Eligible for Board Registration & Academic Testimonial.';

    if (!regNo || regNo === 'N/A' || regNo === '-') {
      clearanceStatus = 'Incomplete Reg';
      notes = 'Missing Board Registration Number in Student Directory.';
    } else if (!rec.isPassed) {
      clearanceStatus = 'Hold (Academic)';
      notes = `Failed ${rec.failedSubjectCodes.join(', ') || 'required subject(s)'}.`;
    } else if (attPct < minAttendancePercent) {
      clearanceStatus = 'Hold (Attendance)';
      notes = `Attendance ${attPct}% is below minimum ${minAttendancePercent}%.`;
    }

    return {
      student:
        stu ||
        ({
          id: rec.studentId,
          systemId: rec.systemId,
          rollNumber: rec.rollNumber,
          fullName: rec.studentName,
          className: rec.className,
          sectionName: rec.sectionName,
          group: rec.group,
          shift: rec.shift,
          fatherName: rec.fatherName,
          motherName: rec.motherName,
          registrationNumber: rec.registrationNumber,
        } as Student),
      registrationNumber: regNo || '—',
      totalObtained: rec.totalMarksObtained,
      totalFull: rec.totalFullMarks,
      percentage: pct,
      finalGPA: rec.finalGPA,
      finalGrade: rec.finalLetterGrade,
      isPassed: rec.isPassed,
      attendancePercent: attPct,
      attendancePresent: presentDays,
      attendanceTotal: totalDays,
      clearanceStatus,
      notes,
    };
  });
}

export function buildAbsenteeAndPendingReport(
  exam: Exam,
  cohortStudents: Student[],
  classSubjects: Subject[],
  markEntries: MarkEntry[],
  teachers: Teacher[],
  sectionFilter: string
): MissingAndAbsentSubjectRow[] {
  const excluded = new Set(exam.excludedSubjectIds || []);
  const activeSubjects = classSubjects.filter((s) => !excluded.has(s.id));

  return activeSubjects.map((sub) => {
    const eligible = cohortStudents.filter((stu) => {
      const hasMark = markEntries.some(
        (m) => m.examId === exam.id && m.studentId === stu.id && m.subjectId === sub.id
      );
      return subjectAppliesToStudent(sub, stu, { hasExistingMark: hasMark });
    });

    const assign =
      (exam.examinerAssignments || []).find(
        (a) =>
          a.className === sub.classLevel &&
          a.subjectId === sub.id &&
          (a.sectionName === sectionFilter || a.sectionName === 'Common')
      ) ||
      (exam.examRoutine || []).find(
        (r) =>
          r.className === sub.classLevel &&
          r.subjectId === sub.id &&
          (!r.sectionName || r.sectionName === sectionFilter || r.sectionName === 'Common')
      );
    const teacherId =
      assign && 'teacherId' in assign
        ? assign.teacherId
        : assign && 'inspectorTeacherId' in assign
        ? assign.inspectorTeacherId
        : '';
    const deadline =
      assign && 'deadline' in assign
        ? assign.deadline || ''
        : assign && 'entryDeadline' in assign
        ? assign.entryDeadline || ''
        : '';
    const teacher = teachers.find((t) => t.id === teacherId);

    const absentStudents: Array<{ rollNumber: number; fullName: string; systemId: string }> = [];
    const missingStudents: Array<{ rollNumber: number; fullName: string; systemId: string }> = [];
    let enteredCount = 0;
    let sentCount = 0;

    for (const stu of eligible) {
      const m = markEntries.find(
        (entry) =>
          entry.examId === exam.id &&
          entry.studentId === stu.id &&
          entry.subjectId === sub.id
      );
      if (!m) {
        missingStudents.push({
          rollNumber: stu.rollNumber,
          fullName: stu.fullName,
          systemId: stu.systemId,
        });
      } else if (m.isAbsent) {
        absentStudents.push({
          rollNumber: stu.rollNumber,
          fullName: stu.fullName,
          systemId: stu.systemId,
        });
        if (m.isSentToTabulation) sentCount++;
      } else {
        enteredCount++;
        if (m.isSentToTabulation) sentCount++;
      }
    }

    return {
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      inspectorName: teacher?.name || 'Unassigned',
      deadline,
      totalEligible: eligible.length,
      enteredCount,
      absentCount: absentStudents.length,
      missingCount: missingStudents.length,
      sentCount,
      absentStudents,
      missingStudents,
    };
  });
}

export function computeSubjectHighestMarksMap(
  records: ExamResultRecord[]
): Record<string, number> {
  const highest: Record<string, number> = {};
  for (const rec of records) {
    for (const sub of rec.subjects) {
      if (sub.isAbsent) continue;
      const code = sub.subjectCode;
      const prev = highest[code];
      if (prev === undefined || sub.total > prev) {
        highest[code] = sub.total;
      }
    }
  }
  return highest;
}

export interface NoticeBoardMeritItem {
  meritRank: number;
  sectionRank?: number;
  rollNumber: number;
  systemId: string;
  studentName: string;
  className: string;
  sectionName: string;
  group: string;
  totalObtained: number;
  totalFull: number;
  percentage: number;
  finalGPA: number;
  finalLetterGrade: string;
  remarks: string;
}

export interface NoticeBoardFailedItem {
  rollNumber: number;
  systemId: string;
  studentName: string;
  className: string;
  sectionName: string;
  failedSubjectCodes: string[];
  totalObtained: number;
}

export interface NoticeBoardResultReport {
  enrolled: number;
  appeared: number;
  passed: number;
  failed: number;
  absentAllCount: number;
  passPercent: number;
  aPlusCount: number;
  highestGrandTotal: number;
  highestGrandFull: number;
  highestHolderLabel: string;
  meritList: NoticeBoardMeritItem[];
  failedList: NoticeBoardFailedItem[];
}

export function buildNoticeBoardResultReport(
  records: ExamResultRecord[],
  cohortStudents: Student[]
): NoticeBoardResultReport {
  const ranked = computeClassAndSectionMeritRanks(records);
  const enrolled = Math.max(cohortStudents.length, ranked.length);
  const appearedRecords = ranked.filter(
    (rec) => rec.subjects.length > 0 && rec.subjects.some((s) => !s.isAbsent)
  );
  const appeared = appearedRecords.length;
  const absentAllCount = Math.max(0, enrolled - appeared);

  const passedRecords = ranked
    .filter((r) => r.isPassed)
    .sort(
      (a, b) =>
        (a.classRank || 9999) - (b.classRank || 9999) ||
        b.finalGPA - a.finalGPA ||
        b.totalMarksObtained - a.totalMarksObtained ||
        a.rollNumber - b.rollNumber
    );

  const failedRecords = ranked
    .filter((r) => !r.isPassed)
    .sort((a, b) => a.rollNumber - b.rollNumber);

  const aPlusCount = passedRecords.filter((r) => r.finalLetterGrade === 'A+').length;

  let topRecord: ExamResultRecord | null = null;
  for (const r of ranked) {
    if (!topRecord || r.totalMarksObtained > topRecord.totalMarksObtained) {
      topRecord = r;
    }
  }

  const meritList: NoticeBoardMeritItem[] = passedRecords.map((r, idx) => {
    const pct =
      r.totalFullMarks > 0
        ? Number(((r.totalMarksObtained / r.totalFullMarks) * 100).toFixed(1))
        : 0;
    const rank = r.classRank || idx + 1;
    const remark =
      rank <= 3
        ? rank === 1
          ? '1st Position'
          : rank === 2
          ? '2nd Position'
          : '3rd Position'
        : r.finalLetterGrade === 'A+'
        ? 'Distinction (A+)'
        : 'Passed';
    return {
      meritRank: rank,
      sectionRank: r.sectionRank,
      rollNumber: r.rollNumber,
      systemId: r.systemId,
      studentName: r.studentName,
      className: r.className,
      sectionName: r.sectionName,
      group: r.group,
      totalObtained: r.totalMarksObtained,
      totalFull: r.totalFullMarks,
      percentage: pct,
      finalGPA: r.finalGPA,
      finalLetterGrade: r.finalLetterGrade,
      remarks: remark,
    };
  });

  const failedList: NoticeBoardFailedItem[] = failedRecords.map((r) => ({
    rollNumber: r.rollNumber,
    systemId: r.systemId,
    studentName: r.studentName,
    className: r.className,
    sectionName: r.sectionName,
    failedSubjectCodes: r.failedSubjectCodes,
    totalObtained: r.totalMarksObtained,
  }));

  return {
    enrolled,
    appeared,
    passed: passedRecords.length,
    failed: failedRecords.length,
    absentAllCount,
    passPercent: appeared > 0 ? Number(((passedRecords.length / appeared) * 100).toFixed(1)) : 0,
    aPlusCount,
    highestGrandTotal: topRecord?.totalMarksObtained ?? 0,
    highestGrandFull: topRecord?.totalFullMarks ?? 0,
    highestHolderLabel: topRecord
      ? `Roll #${topRecord.rollNumber} (${topRecord.studentName})`
      : '—',
    meritList,
    failedList,
  };
}

export interface ClassResultSummaryBucket {
  bucketLabel: string;
  enrolled: number;
  appeared: number;
  passed: number;
  failed: number;
  absent: number;
  passPercent: number;
  gradeCounts: {
    'A+': number;
    A: number;
    'A-': number;
    B: number;
    C: number;
    D: number;
    F: number;
  };
  topperSummary: string;
}

export interface ClassResultSummaryReport {
  overall: ClassResultSummaryBucket;
  byCohort: ClassResultSummaryBucket[];
}

function summarizeBucket(
  label: string,
  records: ExamResultRecord[],
  enrolledCount: number
): ClassResultSummaryBucket {
  const gradeCounts = { 'A+': 0, A: 0, 'A-': 0, B: 0, C: 0, D: 0, F: 0 };
  const appeared = records.filter(
    (r) => r.subjects.length > 0 && r.subjects.some((s) => !s.isAbsent)
  ).length;
  const passed = records.filter((r) => r.isPassed).length;
  const failed = records.length - passed;
  const enrolled = Math.max(enrolledCount, records.length);
  const absent = Math.max(0, enrolled - appeared);

  let best: ExamResultRecord | null = null;
  for (const r of records) {
    const g = r.finalLetterGrade as keyof typeof gradeCounts;
    if (g in gradeCounts) {
      gradeCounts[g]++;
    } else if (!r.isPassed) {
      gradeCounts.F++;
    }
    if (
      r.isPassed &&
      (!best ||
        r.finalGPA > best.finalGPA ||
        (r.finalGPA === best.finalGPA && r.totalMarksObtained > best.totalMarksObtained))
    ) {
      best = r;
    }
  }

  return {
    bucketLabel: label,
    enrolled,
    appeared,
    passed,
    failed,
    absent,
    passPercent: appeared > 0 ? Number(((passed / appeared) * 100).toFixed(1)) : 0,
    gradeCounts,
    topperSummary: best
      ? `#${best.rollNumber} ${best.studentName} (${best.finalGPA.toFixed(2)}, ${best.totalMarksObtained})`
      : '—',
  };
}

export function buildClassResultSummaryReport(
  records: ExamResultRecord[],
  cohortStudents: Student[]
): ClassResultSummaryReport {
  const ranked = computeClassAndSectionMeritRanks(records);
  const overall = summarizeBucket('Combined Cohort', ranked, cohortStudents.length);

  const groupKeys = new Map<string, { recs: ExamResultRecord[]; enrolled: number }>();
  for (const stu of cohortStudents) {
    const key = `${stu.className} · ${stu.group} · Sec ${stu.sectionName}`;
    const entry = groupKeys.get(key) || { recs: [], enrolled: 0 };
    entry.enrolled++;
    groupKeys.set(key, entry);
  }
  for (const r of ranked) {
    const key = `${r.className} · ${r.group} · Sec ${r.sectionName}`;
    const entry = groupKeys.get(key) || { recs: [], enrolled: 0 };
    entry.recs.push(r);
    groupKeys.set(key, entry);
  }

  const byCohort = Array.from(groupKeys.entries())
    .filter(([, v]) => v.recs.length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => summarizeBucket(key, v.recs, v.enrolled));

  return { overall, byCohort };
}

