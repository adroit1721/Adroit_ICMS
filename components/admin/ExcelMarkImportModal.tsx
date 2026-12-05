'use client';

import React from 'react';
import { CheckCircle2, AlertTriangle, FileSpreadsheet, X, UploadCloud } from 'lucide-react';
import { ExcelMarkPreviewRow } from '@/lib/excel-marks';

interface ExcelMarkImportModalProps {
  isOpen: boolean;
  fileName: string;
  subjectName: string;
  subjectCode: string;
  ctEnabled: boolean;
  cqEnabled: boolean;
  mcqEnabled: boolean;
  pracEnabled: boolean;
  customHeadLabels: Array<{ id: string; label: string }>;
  rows: ExcelMarkPreviewRow[];
  onClose: () => void;
  onConfirmImport: (readyRows: ExcelMarkPreviewRow[]) => void;
}

export default function ExcelMarkImportModal({
  isOpen,
  fileName,
  subjectName,
  subjectCode,
  ctEnabled,
  cqEnabled,
  mcqEnabled,
  pracEnabled,
  customHeadLabels,
  rows,
  onClose,
  onConfirmImport,
}: ExcelMarkImportModalProps) {
  if (!isOpen) return null;

  const readyRows = rows.filter((r) => r.status === 'ready');
  const unchangedRows = rows.filter((r) => r.status === 'unchanged');
  const errorRows = rows.filter((r) => r.status === 'error');

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[88vh] flex flex-col shadow-2xl border border-outline-variant/30 overflow-hidden text-xs">
        <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/20 bg-surface-container-low/50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-on-surface truncate">
                Excel Bulk Marks Validation &amp; Import Preview
              </h3>
              <p className="text-[11px] text-on-surface-variant truncate">
                {subjectName} ({subjectCode}) &bull; File: <span className="font-mono">{fileName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-3 px-6 py-3 bg-surface-container-lowest border-b border-outline-variant/20">
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">Ready to Import</span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-900">
                {readyRows.length}
              </span>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-700" />
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-on-surface-variant block">Unchanged / Blank</span>
              <span className="text-lg font-bold font-mono tabular-nums text-on-surface">
                {unchangedRows.length}
              </span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-red-800 block">Validation Errors</span>
              <span className="text-lg font-bold font-mono tabular-nums text-red-900">
                {errorRows.length}
              </span>
            </div>
            <AlertTriangle className="w-5 h-5 text-red-700" />
          </div>
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-auto p-6">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-on-surface-variant">
              No rows were detected in the uploaded spreadsheet. Please use the downloaded Marks template.
            </div>
          ) : (
            <table className="w-full text-left border-collapse border border-outline-variant/25 text-xs">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/25">
                  <th className="py-2 px-2.5 border border-outline-variant/20 font-semibold">Row</th>
                  <th className="py-2 px-2.5 border border-outline-variant/20 font-semibold">System ID &amp; Roll</th>
                  <th className="py-2 px-2.5 border border-outline-variant/20 font-semibold">Student Name</th>
                  <th className="py-2 px-2.5 border border-outline-variant/20 font-semibold text-center">AB</th>
                  {ctEnabled && <th className="py-2 px-2 border border-outline-variant/20 font-semibold text-center">CT</th>}
                  {cqEnabled && <th className="py-2 px-2 border border-outline-variant/20 font-semibold text-center">CQ</th>}
                  {mcqEnabled && <th className="py-2 px-2 border border-outline-variant/20 font-semibold text-center">MCQ</th>}
                  {pracEnabled && <th className="py-2 px-2 border border-outline-variant/20 font-semibold text-center">Prac</th>}
                  {customHeadLabels.map((c) => (
                    <th key={c.id} className="py-2 px-2 border border-outline-variant/20 font-semibold text-center">
                      {c.label}
                    </th>
                  ))}
                  <th className="py-2 px-2.5 border border-outline-variant/20 font-semibold">Validation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15">
                {rows.map((r) => (
                  <tr
                    key={`${r.rowIndex}-${r.systemId}`}
                    className={
                      r.status === 'error'
                        ? 'bg-red-50/70'
                        : r.status === 'ready'
                        ? 'bg-emerald-50/35'
                        : 'bg-white text-on-surface-variant'
                    }
                  >
                    <td className="py-2 px-2.5 border border-outline-variant/20 font-mono">#{r.rowIndex}</td>
                    <td className="py-2 px-2.5 border border-outline-variant/20 font-mono font-semibold">
                      {r.systemId} &bull; #{r.rollNumber}
                    </td>
                    <td className="py-2 px-2.5 border border-outline-variant/20 font-semibold text-on-surface">
                      {r.studentName}
                    </td>
                    <td className="py-2 px-2.5 border border-outline-variant/20 text-center font-mono font-bold">
                      {r.isAbsent ? <span className="text-red-700">AB</span> : '—'}
                    </td>
                    {ctEnabled && (
                      <td className="py-2 px-2 border border-outline-variant/20 text-center font-mono tabular-nums">
                        {r.isAbsent ? 'AB' : r.ct}
                      </td>
                    )}
                    {cqEnabled && (
                      <td className="py-2 px-2 border border-outline-variant/20 text-center font-mono tabular-nums">
                        {r.isAbsent ? 'AB' : r.cq}
                      </td>
                    )}
                    {mcqEnabled && (
                      <td className="py-2 px-2 border border-outline-variant/20 text-center font-mono tabular-nums">
                        {r.isAbsent ? 'AB' : r.mcq}
                      </td>
                    )}
                    {pracEnabled && (
                      <td className="py-2 px-2 border border-outline-variant/20 text-center font-mono tabular-nums">
                        {r.isAbsent ? 'AB' : r.practical}
                      </td>
                    )}
                    {customHeadLabels.map((c) => (
                      <td key={c.id} className="py-2 px-2 border border-outline-variant/20 text-center font-mono tabular-nums">
                        {r.isAbsent ? 'AB' : (r.customMarks[c.id] ?? 0)}
                      </td>
                    ))}
                    <td className="py-2 px-2.5 border border-outline-variant/20">
                      <span
                        className={`font-semibold ${
                          r.status === 'error'
                            ? 'text-red-700'
                            : r.status === 'ready'
                            ? 'text-emerald-800'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        {r.message}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-6 py-4 border-t border-outline-variant/20 bg-surface-container-low/50 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-on-surface-variant">
            {errorRows.length > 0
              ? 'Error rows are automatically skipped. Fix them in Excel or edit directly in the mark roster after import.'
              : 'All validated mark entries will be saved directly to the examination ledger.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={readyRows.length === 0}
              onClick={() => onConfirmImport(readyRows)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white font-bold cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Commit {readyRows.length} Validated Score{readyRows.length === 1 ? '' : 's'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
