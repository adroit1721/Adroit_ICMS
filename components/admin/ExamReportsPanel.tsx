'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  Printer,
  ClipboardList,
  Award,
  Layers,
} from 'lucide-react';
import {
  CMSConfig,
  Exam,
  ExamResultRecord,
  NamedExamReportPreset,
  Signatory,
  Student,
} from '@/lib/types';
import {
  buildClassResultSummaryReport,
  buildFailureAnalysisReport,
  buildNoticeBoardResultReport,
} from '@/lib/exam-reports';
import { formatDateDDMMYYYY } from '@/lib/academic-helpers';
import CustomExamReportBuilder from '@/components/admin/CustomExamReportBuilder';

export type ExamReportViewId =
  | 'notice-board'
  | 'class-summary'
  | 'failure-analysis'
  | 'custom-builder';

interface ExamReportsPanelProps {
  reportView: ExamReportViewId;
  currentExam: Exam;
  cohortStudents: Student[];
  compiledRecords: ExamResultRecord[];
  queriedClass: string;
  queriedSection: string;
  gradingMode: 'gpa' | 'marks-only';
  cmsConfig?: CMSConfig;
  signatories?: Signatory[];
  onSaveReportPresets?: (presets: NamedExamReportPreset[]) => void;
}

export default function ExamReportsPanel({
  reportView,
  currentExam,
  cohortStudents,
  compiledRecords,
  queriedClass,
  queriedSection,
  gradingMode,
  cmsConfig,
  signatories,
  onSaveReportPresets,
}: ExamReportsPanelProps) {
  const isMarksOnly = gradingMode === 'marks-only';
  const [failureGroupingMode, setFailureGroupingMode] = useState<'cohort' | 'combined'>('cohort');

  const noticeBoardReport = useMemo(
    () => buildNoticeBoardResultReport(compiledRecords, cohortStudents),
    [compiledRecords, cohortStudents]
  );

  const classSummaryReport = useMemo(
    () => buildClassResultSummaryReport(compiledRecords, cohortStudents),
    [compiledRecords, cohortStudents]
  );

  const failureReport = useMemo(
    () => buildFailureAnalysisReport(compiledRecords),
    [compiledRecords]
  );

  const enabledSignatories = useMemo(
    () => (signatories ?? currentExam.signatories ?? []).filter((s) => s.enabled),
    [signatories, currentExam.signatories]
  );

  const sectionScopeLabel =
    queriedSection === 'ALL' ? 'All Sections' : `Section ${queriedSection}`;
  const classScopeLabel =
    queriedClass === 'ALL' ? 'All Classes Combined' : queriedClass;

  const renderInstitutionalHeader = (reportHeading: string, reportSubnote: string) => (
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
          {reportHeading}
        </div>
        <div className="text-xs font-semibold text-slate-800">
          {currentExam.title} ({currentExam.academicYear})
        </div>
        <div className="text-[11px] font-mono text-slate-600">
          {classScopeLabel} &bull; {sectionScopeLabel} &bull; {reportSubnote}
        </div>
      </div>
    </div>
  );

  const renderSignatoriesFooter = () => {
    if (enabledSignatories.length === 0) return null;
    return (
      <div className="pt-10 pb-2 px-4 flex flex-wrap justify-around items-end gap-6 border-t border-slate-200 mt-4 text-xs">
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
    );
  };

  const downloadCsv = (filename: string, headers: string[], bodyRows: Array<Array<string | number>>) => {
    const csvLines = [
      headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','),
      ...bodyRows.map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (reportView === 'custom-builder') {
    return (
      <CustomExamReportBuilder
        currentExam={currentExam}
        compiledRecords={compiledRecords}
        queriedClass={queriedClass}
        queriedSection={queriedSection}
        gradingMode={gradingMode}
        cmsConfig={cmsConfig}
        signatories={signatories}
        onSaveReportPresets={onSaveReportPresets}
      />
    );
  }

  if (reportView === 'notice-board') {
    const passedRolls = [...noticeBoardReport.meritList].sort(
      (a, b) => a.rollNumber - b.rollNumber
    );
    return (
      <div className="rounded-2xl bg-white border border-slate-300 p-6 space-y-5 text-xs print:border-none print:p-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-3 no-print">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-primary-container" />
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Notice Board Merit &amp; Roll List
              </h3>
              <p className="text-[11px] text-on-surface-variant">
                Ready for A4 school notice-board posting with pass/fail roll register and merit positions.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `notice_board_merit_${queriedClass}_${currentExam.term}.csv`,
                  [
                    'Merit Rank',
                    'Sec Rank',
                    'Roll',
                    'System ID',
                    'Student Name',
                    'Class',
                    'Section',
                    'Group',
                    'Obtained',
                    'Full Marks',
                    'Percentage %',
                    ...(isMarksOnly ? [] : ['GPA', 'Grade']),
                    'Remarks',
                  ],
                  noticeBoardReport.meritList.map((m) => [
                    m.meritRank,
                    m.sectionRank ?? '',
                    m.rollNumber,
                    m.systemId,
                    m.studentName,
                    m.className,
                    m.sectionName,
                    m.group,
                    m.totalObtained,
                    m.totalFull,
                    `${m.percentage}%`,
                    ...(isMarksOnly ? [] : [m.finalGPA.toFixed(2), m.finalLetterGrade]),
                    m.remarks,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary-container text-on-primary font-bold cursor-pointer hover:bg-primary"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Notice Sheet (A4)
            </button>
          </div>
        </div>

        {renderInstitutionalHeader(
          'Official Examination Result Notice & Merit List',
          `Published: ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`
        )}

        {/* Notice-Board KPI Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <div className="p-2.5 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Enrolled</span>
            <span className="text-base font-bold font-mono tabular-nums">{noticeBoardReport.enrolled}</span>
          </div>
          <div className="p-2.5 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Appeared</span>
            <span className="text-base font-bold font-mono tabular-nums">{noticeBoardReport.appeared}</span>
          </div>
          <div className="p-2.5 border border-emerald-300 bg-emerald-50">
            <span className="text-[10px] font-semibold text-emerald-900 uppercase block">Passed</span>
            <span className="text-base font-bold font-mono tabular-nums text-emerald-900">
              {noticeBoardReport.passed}
            </span>
          </div>
          <div className="p-2.5 border border-red-300 bg-red-50">
            <span className="text-[10px] font-semibold text-red-900 uppercase block">Failed</span>
            <span className="text-base font-bold font-mono tabular-nums text-red-900">
              {noticeBoardReport.failed}
            </span>
          </div>
          <div className="p-2.5 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Absent (All)</span>
            <span className="text-base font-bold font-mono tabular-nums">{noticeBoardReport.absentAllCount}</span>
          </div>
          <div className="p-2.5 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Pass Rate</span>
            <span className="text-base font-bold font-mono tabular-nums">{noticeBoardReport.passPercent}%</span>
          </div>
          <div className="p-2.5 border border-amber-300 bg-amber-50">
            <span className="text-[10px] font-semibold text-amber-900 uppercase block">
              {isMarksOnly ? 'Highest Score' : 'GPA 5.0 (A+)'}
            </span>
            <span className="text-base font-bold font-mono tabular-nums text-amber-950">
              {isMarksOnly
                ? `${noticeBoardReport.highestGrandTotal}/${noticeBoardReport.highestGrandFull}`
                : noticeBoardReport.aPlusCount}
            </span>
          </div>
        </div>

        <div className="p-2.5 border border-slate-300 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span>
            <strong>Highest Aggregate Marks:</strong>{' '}
            <span className="font-mono font-bold tabular-nums">
              {noticeBoardReport.highestGrandTotal} / {noticeBoardReport.highestGrandFull}
            </span>{' '}
            &mdash; {noticeBoardReport.highestHolderLabel}
          </span>
          <span className="font-mono text-slate-600">
            Mode: {isMarksOnly ? 'Marks-Only Assessment' : 'NCTB GPA 5.00 Standard'}
          </span>
        </div>

        {/* Merit List Table */}
        <div className="space-y-1.5">
          <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
            Merit Position Register (Successful Candidates)
          </h4>
          {noticeBoardReport.meritList.length === 0 ? (
            <div className="p-5 border border-slate-300 text-center text-slate-600">
              No passed candidates found in this queried cohort.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold">
                    <th className="py-1.5 px-2 border border-slate-300 text-center w-16">Merit</th>
                    <th className="py-1.5 px-2 border border-slate-300 text-center w-16">Roll #</th>
                    <th className="py-1.5 px-2.5 border border-slate-300">Candidate Name &amp; ID</th>
                    <th className="py-1.5 px-2 border border-slate-300">Class · Group · Sec</th>
                    <th className="py-1.5 px-2 border border-slate-300 text-center">Marks</th>
                    <th className="py-1.5 px-2 border border-slate-300 text-center">%</th>
                    {!isMarksOnly && (
                      <>
                        <th className="py-1.5 px-2 border border-slate-300 text-center">GPA</th>
                        <th className="py-1.5 px-2 border border-slate-300 text-center">Grade</th>
                      </>
                    )}
                    <th className="py-1.5 px-2.5 border border-slate-300">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {noticeBoardReport.meritList.map((item) => (
                    <tr key={item.systemId} className="hover:bg-slate-50/70">
                      <td className="py-1.5 px-2 border border-slate-300 text-center font-mono font-bold tabular-nums">
                        #{item.meritRank}
                      </td>
                      <td className="py-1.5 px-2 border border-slate-300 text-center font-mono font-bold tabular-nums">
                        {item.rollNumber}
                      </td>
                      <td className="py-1.5 px-2.5 border border-slate-300">
                        <span className="font-bold text-slate-900">{item.studentName}</span>
                        <span className="ml-1.5 text-[10px] font-mono text-slate-500">({item.systemId})</span>
                      </td>
                      <td className="py-1.5 px-2 border border-slate-300 text-[11px] text-slate-700">
                        {item.className} &middot; {item.group} &middot; Sec {item.sectionName}
                      </td>
                      <td className="py-1.5 px-2 border border-slate-300 text-center font-mono font-bold tabular-nums">
                        {item.totalObtained}/{item.totalFull}
                      </td>
                      <td className="py-1.5 px-2 border border-slate-300 text-center font-mono tabular-nums">
                        {item.percentage}%
                      </td>
                      {!isMarksOnly && (
                        <>
                          <td className="py-1.5 px-2 border border-slate-300 text-center font-mono font-bold tabular-nums text-primary-container">
                            {item.finalGPA.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300 text-center font-bold">
                            {item.finalLetterGrade}
                          </td>
                        </>
                      )}
                      <td className="py-1.5 px-2.5 border border-slate-300 text-[11px] font-semibold text-emerald-900">
                        {item.remarks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Notice-Board Roll Number Blocks (Passed vs Failed) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-3.5 border border-slate-300 bg-slate-50/50 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
              <h4 className="font-bold text-emerald-900 uppercase tracking-wider text-[11px]">
                Passed Roll Numbers ({passedRolls.length})
              </h4>
              <span className="text-[10px] font-mono text-slate-600">Promoted</span>
            </div>
            {passedRolls.length === 0 ? (
              <p className="text-slate-500">No passed roll numbers.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 font-mono tabular-nums text-[11px]">
                {passedRolls.map((m) => (
                  <span
                    key={m.systemId}
                    className="px-2 py-0.5 border border-slate-300 bg-white font-bold text-slate-900"
                    title={`${m.studentName} (${m.finalLetterGrade})`}
                  >
                    {m.rollNumber}
                    {!isMarksOnly && m.finalLetterGrade === 'A+' ? '*' : ''}
                  </span>
                ))}
              </div>
            )}
            {!isMarksOnly && passedRolls.some((r) => r.finalLetterGrade === 'A+') && (
              <p className="text-[10px] text-slate-600 pt-1">
                * Asterisk denotes GPA 5.00 (A+) Distinction holder.
              </p>
            )}
          </div>

          <div className="p-3.5 border border-slate-300 bg-slate-50/50 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
              <h4 className="font-bold text-red-900 uppercase tracking-wider text-[11px]">
                Unsuccessful / Referred Roll Numbers ({noticeBoardReport.failedList.length})
              </h4>
              <span className="text-[10px] font-mono text-slate-600">Failed Codes</span>
            </div>
            {noticeBoardReport.failedList.length === 0 ? (
              <p className="text-emerald-800 font-semibold">100% Passed — Zero unsuccessful candidates.</p>
            ) : (
              <div className="space-y-1 text-[11px]">
                {noticeBoardReport.failedList.map((f) => (
                  <div
                    key={f.systemId}
                    className="flex items-center justify-between gap-2 px-2 py-1 border border-slate-200 bg-white"
                  >
                    <span className="font-mono font-bold text-red-800 tabular-nums">
                      Roll #{f.rollNumber} &middot; {f.studentName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-700">
                      [{f.failedSubjectCodes.join(', ') || 'Absent/Core'}]
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {renderSignatoriesFooter()}
      </div>
    );
  }

  if (reportView === 'class-summary') {
    const o = classSummaryReport.overall;
    return (
      <div className="rounded-2xl bg-white border border-slate-300 p-6 space-y-5 text-xs print:border-none print:p-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-3 no-print">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 text-secondary" />
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Class Summary Report
              </h3>
              <p className="text-[11px] text-on-surface-variant">
                Principal &amp; Governing Body overview with enrolled/appeared counts, pass %, A+ to F tally, and toppers per class, group &amp; section.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `class_result_summary_${queriedClass}_${currentExam.term}.csv`,
                  [
                    'Class · Group · Section',
                    'Enrolled',
                    'Appeared',
                    'Passed',
                    'Failed',
                    'Absent',
                    'Pass %',
                    ...(isMarksOnly ? [] : ['A+', 'A', 'A-', 'B', 'C', 'D', 'F']),
                    'Section Topper',
                  ],
                  [
                    ...classSummaryReport.byCohort.map((b) => [
                      b.bucketLabel,
                      b.enrolled,
                      b.appeared,
                      b.passed,
                      b.failed,
                      b.absent,
                      `${b.passPercent}%`,
                      ...(isMarksOnly
                        ? []
                        : [
                            b.gradeCounts['A+'],
                            b.gradeCounts.A,
                            b.gradeCounts['A-'],
                            b.gradeCounts.B,
                            b.gradeCounts.C,
                            b.gradeCounts.D,
                            b.gradeCounts.F,
                          ]),
                      b.topperSummary,
                    ]),
                    [
                      o.bucketLabel,
                      o.enrolled,
                      o.appeared,
                      o.passed,
                      o.failed,
                      o.absent,
                      `${o.passPercent}%`,
                      ...(isMarksOnly
                        ? []
                        : [
                            o.gradeCounts['A+'],
                            o.gradeCounts.A,
                            o.gradeCounts['A-'],
                            o.gradeCounts.B,
                            o.gradeCounts.C,
                            o.gradeCounts.D,
                            o.gradeCounts.F,
                          ]),
                      o.topperSummary,
                    ],
                  ]
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary-container text-on-primary font-bold cursor-pointer hover:bg-primary"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Summary Sheet
            </button>
          </div>
        </div>

        {renderInstitutionalHeader(
          'Class Result Summary & GPA Count Register',
          `Date: ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`
        )}

        {/* Overall Cohort KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="p-3 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Total Enrolled</span>
            <span className="text-lg font-bold font-mono tabular-nums">{o.enrolled}</span>
          </div>
          <div className="p-3 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Appeared</span>
            <span className="text-lg font-bold font-mono tabular-nums">{o.appeared}</span>
          </div>
          <div className="p-3 border border-emerald-300 bg-emerald-50">
            <span className="text-[10px] font-semibold text-emerald-900 uppercase block">Passed</span>
            <span className="text-lg font-bold font-mono tabular-nums text-emerald-900">{o.passed}</span>
          </div>
          <div className="p-3 border border-red-300 bg-red-50">
            <span className="text-[10px] font-semibold text-red-900 uppercase block">Failed</span>
            <span className="text-lg font-bold font-mono tabular-nums text-red-900">{o.failed}</span>
          </div>
          <div className="p-3 border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-semibold text-slate-600 uppercase block">Pass Rate</span>
            <span className="text-lg font-bold font-mono tabular-nums">{o.passPercent}%</span>
          </div>
          <div className="p-3 border border-amber-300 bg-amber-50">
            <span className="text-[10px] font-semibold text-amber-900 uppercase block">Cohort Topper</span>
            <span className="text-[11px] font-bold text-amber-950 block mt-0.5 truncate" title={o.topperSummary}>
              {o.topperSummary}
            </span>
          </div>
        </div>

        {/* Section / Group Breakdown Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-bold">
                <th className="py-2 px-2.5 border border-slate-300">Class &middot; Group &middot; Section</th>
                <th className="py-2 px-2 border border-slate-300 text-center">Enrolled</th>
                <th className="py-2 px-2 border border-slate-300 text-center">Appeared</th>
                <th className="py-2 px-2 border border-slate-300 text-center">Passed</th>
                <th className="py-2 px-2 border border-slate-300 text-center">Failed</th>
                <th className="py-2 px-2 border border-slate-300 text-center">Absent</th>
                <th className="py-2 px-2 border border-slate-300 text-center">Pass %</th>
                {!isMarksOnly && (
                  <>
                    <th className="py-2 px-1.5 border border-slate-300 text-center text-emerald-900">A+</th>
                    <th className="py-2 px-1.5 border border-slate-300 text-center">A</th>
                    <th className="py-2 px-1.5 border border-slate-300 text-center">A-</th>
                    <th className="py-2 px-1.5 border border-slate-300 text-center">B</th>
                    <th className="py-2 px-1.5 border border-slate-300 text-center">C</th>
                    <th className="py-2 px-1.5 border border-slate-300 text-center">D</th>
                    <th className="py-2 px-1.5 border border-slate-300 text-center text-red-800">F</th>
                  </>
                )}
                <th className="py-2 px-2.5 border border-slate-300">Topper</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
              {classSummaryReport.byCohort.map((row) => (
                <tr key={row.bucketLabel} className="hover:bg-slate-50/70">
                  <td className="py-2 px-2.5 border border-slate-300 font-sans font-bold text-slate-900">
                    {row.bucketLabel}
                  </td>
                  <td className="py-2 px-2 border border-slate-300 text-center">{row.enrolled}</td>
                  <td className="py-2 px-2 border border-slate-300 text-center">{row.appeared}</td>
                  <td className="py-2 px-2 border border-slate-300 text-center font-bold text-emerald-900">
                    {row.passed}
                  </td>
                  <td className="py-2 px-2 border border-slate-300 text-center font-bold text-red-800">
                    {row.failed}
                  </td>
                  <td className="py-2 px-2 border border-slate-300 text-center">{row.absent}</td>
                  <td className="py-2 px-2 border border-slate-300 text-center font-bold">
                    {row.passPercent}%
                  </td>
                  {!isMarksOnly && (
                    <>
                      <td className="py-2 px-1.5 border border-slate-300 text-center font-bold text-emerald-900">
                        {row.gradeCounts['A+']}
                      </td>
                      <td className="py-2 px-1.5 border border-slate-300 text-center">{row.gradeCounts.A}</td>
                      <td className="py-2 px-1.5 border border-slate-300 text-center">{row.gradeCounts['A-']}</td>
                      <td className="py-2 px-1.5 border border-slate-300 text-center">{row.gradeCounts.B}</td>
                      <td className="py-2 px-1.5 border border-slate-300 text-center">{row.gradeCounts.C}</td>
                      <td className="py-2 px-1.5 border border-slate-300 text-center">{row.gradeCounts.D}</td>
                      <td className="py-2 px-1.5 border border-slate-300 text-center font-bold text-red-800">
                        {row.gradeCounts.F}
                      </td>
                    </>
                  )}
                  <td className="py-2 px-2.5 border border-slate-300 font-sans text-[11px]">
                    {row.topperSummary}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold font-mono tabular-nums text-slate-900 border-t-2 border-slate-400">
                <td className="py-2 px-2.5 border border-slate-300 font-sans uppercase text-[11px]">
                  Total / {o.bucketLabel}
                </td>
                <td className="py-2 px-2 border border-slate-300 text-center">{o.enrolled}</td>
                <td className="py-2 px-2 border border-slate-300 text-center">{o.appeared}</td>
                <td className="py-2 px-2 border border-slate-300 text-center text-emerald-900">{o.passed}</td>
                <td className="py-2 px-2 border border-slate-300 text-center text-red-800">{o.failed}</td>
                <td className="py-2 px-2 border border-slate-300 text-center">{o.absent}</td>
                <td className="py-2 px-2 border border-slate-300 text-center">{o.passPercent}%</td>
                {!isMarksOnly && (
                  <>
                    <td className="py-2 px-1.5 border border-slate-300 text-center text-emerald-900">
                      {o.gradeCounts['A+']}
                    </td>
                    <td className="py-2 px-1.5 border border-slate-300 text-center">{o.gradeCounts.A}</td>
                    <td className="py-2 px-1.5 border border-slate-300 text-center">{o.gradeCounts['A-']}</td>
                    <td className="py-2 px-1.5 border border-slate-300 text-center">{o.gradeCounts.B}</td>
                    <td className="py-2 px-1.5 border border-slate-300 text-center">{o.gradeCounts.C}</td>
                    <td className="py-2 px-1.5 border border-slate-300 text-center">{o.gradeCounts.D}</td>
                    <td className="py-2 px-1.5 border border-slate-300 text-center text-red-800">
                      {o.gradeCounts.F}
                    </td>
                  </>
                )}
                <td className="py-2 px-2.5 border border-slate-300 font-sans text-[11px]">
                  {o.topperSummary}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {renderSignatoriesFooter()}
      </div>
    );
  }

  // Failed Summary Report (failure-analysis)
  return (
    <div className="rounded-2xl bg-white border border-slate-300 p-6 space-y-5 text-xs print:border-none print:p-2">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-3 no-print">
        <div className="flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-red-700" />
          <div>
            <h3 className="text-sm font-bold text-on-surface">
              Failed Summary Report (Class, Group &amp; Section Wise)
            </h3>
            <p className="text-[11px] text-on-surface-variant">
              Class, Group, and Section-wise failed student roster displaying each student&apos;s failed subject name(s) in a dedicated table column.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-surface-container-low p-0.5 border border-outline-variant/25">
            <button
              type="button"
              onClick={() => setFailureGroupingMode('cohort')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                failureGroupingMode === 'cohort'
                  ? 'bg-white text-primary-container shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Layers className="w-3 h-3" />
              Grouped by Class · Group · Section
            </button>
            <button
              type="button"
              onClick={() => setFailureGroupingMode('combined')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                failureGroupingMode === 'combined'
                  ? 'bg-white text-primary-container shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Combined Table
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `failed_summary_report_${queriedClass}_${currentExam.term}.csv`,
                [
                  'Class',
                  'Group',
                  'Section',
                  'Roll',
                  'System ID',
                  'Student Name',
                  'Fail Count',
                  'Failed Subject Name(s)',
                  'Total Marks',
                ],
                failureReport.byStudent.map((s) => [
                  s.className,
                  s.group,
                  s.sectionName,
                  s.rollNumber,
                  s.systemId,
                  s.studentName,
                  s.failCount,
                  s.failedSubjects.length > 0
                    ? s.failedSubjects
                        .map((f) =>
                          `${f.name} (${f.code}): ${f.isAbsent ? 'AB' : `${f.obtained}/${f.fullMarks}`}`
                        )
                        .join(' | ')
                    : 'Absent / Core Requirement',
                  `${s.totalObtained}/${s.totalFullMarks}`,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary-container text-on-primary font-bold cursor-pointer hover:bg-primary"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Failed Summary
          </button>
        </div>
      </div>

      {renderInstitutionalHeader(
        'Failed Summary Report (Class, Group & Section Wise)',
        `Total Failed Candidates: ${failureReport.byStudent.length}`
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 border border-amber-300 bg-amber-50">
          <span className="text-[11px] font-semibold text-amber-900 block">
            Failed in 1 Subject
          </span>
          <span className="text-xl font-bold font-mono tabular-nums text-amber-950">
            {failureReport.tierCounts.oneSubject}
          </span>
        </div>
        <div className="p-3.5 border border-orange-300 bg-orange-50">
          <span className="text-[11px] font-semibold text-orange-900 block">
            Failed in 2 Subjects
          </span>
          <span className="text-xl font-bold font-mono tabular-nums text-orange-950">
            {failureReport.tierCounts.twoSubjects}
          </span>
        </div>
        <div className="p-3.5 border border-red-300 bg-red-50">
          <span className="text-[11px] font-semibold text-red-900 block">
            Failed in 3+ Subjects
          </span>
          <span className="text-xl font-bold font-mono tabular-nums text-red-950">
            {failureReport.tierCounts.threeOrMore}
          </span>
        </div>
      </div>

      {failureReport.byStudent.length === 0 ? (
        <div className="p-6 border border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold text-center">
          100% Pass Rate — Zero failed students found in this queried cohort.
        </div>
      ) : (
        <div className="space-y-6">
          {failureGroupingMode === 'cohort' ? (
            <div className="space-y-4">
              {failureReport.byCohort.map((bucket) => (
                <div key={bucket.cohortKey} className="border border-slate-300 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 text-xs">
                      {bucket.className} &bull; Group: {bucket.group} &bull; Section: {bucket.sectionName}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-red-100 text-red-900 font-mono font-bold text-[10px]">
                      {bucket.students.length} Failed Student(s)
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-800 border-b border-slate-300">
                          <th className="py-2 px-2 border-r border-slate-300 text-center w-12">SL</th>
                          <th className="py-2 px-2 border-r border-slate-300 text-center w-20">Roll #</th>
                          <th className="py-2 px-2.5 border-r border-slate-300">Student Name &amp; ID</th>
                          <th className="py-2 px-2.5 border-r border-slate-300">Class · Group · Section</th>
                          <th className="py-2 px-2.5 border-r border-slate-300">Failed Subject Name(s)</th>
                          <th className="py-2 px-2 border-r border-slate-300 text-center w-20">Fail Count</th>
                          <th className="py-2 px-2 text-center w-24">Total Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {bucket.students.map((stu, idx) => (
                          <tr key={stu.studentId} className="hover:bg-slate-50/60">
                            <td className="py-2 px-2 border-r border-slate-300 text-center font-mono tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-2 border-r border-slate-300 text-center font-mono font-bold tabular-nums">
                              {stu.rollNumber}
                            </td>
                            <td className="py-2 px-2.5 border-r border-slate-300">
                              <div className="font-bold text-slate-900">{stu.studentName}</div>
                              <div className="text-[10px] font-mono text-slate-500">{stu.systemId}</div>
                            </td>
                            <td className="py-2 px-2.5 border-r border-slate-300 text-[11px] text-slate-700">
                              {stu.className} &middot; {stu.group} &middot; {stu.sectionName}
                            </td>
                            <td className="py-2 px-2.5 border-r border-slate-300">
                              {stu.failedSubjects.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {stu.failedSubjects.map((f) => (
                                    <span
                                      key={f.code}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-900 font-semibold text-[11px]"
                                    >
                                      <span>{f.name}</span>
                                      <span className="font-mono text-[10px] text-red-700">
                                        ({f.isAbsent ? 'AB' : `${f.obtained}/${f.fullMarks}`})
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-red-800 font-semibold">Absent / Core Requirement</span>
                              )}
                            </td>
                            <td className="py-2 px-2 border-r border-slate-300 text-center font-mono font-bold text-red-700 tabular-nums">
                              {stu.failCount}
                            </td>
                            <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-700">
                              {stu.totalObtained}/{stu.totalFullMarks}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 border-b border-slate-300 font-bold">
                    <th className="py-2 px-2 border-r border-slate-300 text-center w-12">SL</th>
                    <th className="py-2 px-2.5 border-r border-slate-300">Class</th>
                    <th className="py-2 px-2.5 border-r border-slate-300">Group</th>
                    <th className="py-2 px-2.5 border-r border-slate-300">Section</th>
                    <th className="py-2 px-2 border-r border-slate-300 text-center w-20">Roll #</th>
                    <th className="py-2 px-2.5 border-r border-slate-300">Student Name &amp; ID</th>
                    <th className="py-2 px-2.5 border-r border-slate-300">Failed Subject Name(s)</th>
                    <th className="py-2 px-2 border-r border-slate-300 text-center w-20">Fail #</th>
                    <th className="py-2 px-2 text-center w-24">Total Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {failureReport.byStudent.map((stu, idx) => (
                    <tr key={stu.studentId} className="hover:bg-slate-50/60">
                      <td className="py-2 px-2 border-r border-slate-300 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300 font-semibold text-slate-900">
                        {stu.className}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300 text-slate-700">
                        {stu.group}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300 text-slate-700">
                        {stu.sectionName}
                      </td>
                      <td className="py-2 px-2 border-r border-slate-300 text-center font-mono font-bold tabular-nums">
                        {stu.rollNumber}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300">
                        <div className="font-bold text-slate-900">{stu.studentName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{stu.systemId}</div>
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300">
                        {stu.failedSubjects.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {stu.failedSubjects.map((f) => (
                              <span
                                key={f.code}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-900 font-semibold text-[11px]"
                              >
                                <span>{f.name}</span>
                                <span className="font-mono text-[10px] text-red-700">
                                  ({f.isAbsent ? 'AB' : `${f.obtained}/${f.fullMarks}`})
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-red-800 font-semibold">Absent / Core Requirement</span>
                        )}
                      </td>
                      <td className="py-2 px-2 border-r border-slate-300 text-center font-mono font-bold text-red-700 tabular-nums">
                        {stu.failCount}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-700">
                        {stu.totalObtained}/{stu.totalFullMarks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Subject-Wise Fail Count Summary */}
          <div className="space-y-2">
            <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
              Subject-Wise Fail Count Summary
            </h4>
            <div className="overflow-x-auto border border-slate-300">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                    <th className="py-2 px-2.5 border border-slate-300 font-semibold">Subject Name (Code)</th>
                    <th className="py-2 px-2 border border-slate-300 font-semibold text-center w-24">Fail Count</th>
                    <th className="py-2 px-2.5 border border-slate-300 font-semibold">Failed Students (Class · Group · Sec · Roll)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {failureReport.bySubject.map((bucket) => (
                    <tr key={bucket.subjectCode} className="hover:bg-slate-50/60">
                      <td className="py-2 px-2.5 border border-slate-300 font-bold text-slate-900">
                        {bucket.subjectName}{' '}
                        <span className="font-mono text-[10px] text-slate-500">({bucket.subjectCode})</span>
                      </td>
                      <td className="py-2 px-2 border border-slate-300 text-center font-mono font-bold text-red-700 tabular-nums">
                        {bucket.failedStudents.length}
                      </td>
                      <td className="py-2 px-2.5 border border-slate-300 text-[11px] text-slate-700">
                        {bucket.failedStudents
                          .map(
                            (fs) =>
                              `${fs.className}/${fs.group}/${fs.sectionName} #${fs.rollNumber} ${fs.studentName} (${
                                fs.isAbsent ? 'AB' : fs.obtained
                              })`
                          )
                          .join(' • ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {renderSignatoriesFooter()}
    </div>
  );
}
