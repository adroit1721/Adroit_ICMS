'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  FileBadge,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { Student } from '@/lib/types';
import type { StudentRemovalAuditEntry } from '@/app/api/students/removal-audit/route';

interface BulkStudentRemovalModalProps {
  students: Student[];
  initialMode: 'delete' | 'tc';
  onBulkDelete: (
    studentIds: string[]
  ) => Promise<{ ok: boolean; deletedIds: string[]; blockedIds: string[]; error?: string }>;
  onMarkTransferred: (
    studentIds: string[],
    tcReason?: string,
    tcIssuedAt?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onCompleted: (result: {
    deletedIds: string[];
    transferredIds: string[];
    message: string;
  }) => void;
  onClose: () => void;
}

const TC_REASON_PRESETS = [
  'Guardian transfer / relocation',
  'Personal / family reason',
  'Admission to another institution',
  'Course completion / withdrawal',
];

export default function BulkStudentRemovalModal({
  students,
  initialMode,
  onBulkDelete,
  onMarkTransferred,
  onCompleted,
  onClose,
}: BulkStudentRemovalModalProps) {
  const [activeTab, setActiveTab] = useState<'delete' | 'tc'>(initialMode);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [protectedEntries, setProtectedEntries] = useState<StudentRemovalAuditEntry[]>([]);
  const [cleanEntries, setCleanEntries] = useState<StudentRemovalAuditEntry[]>([]);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [tcReason, setTcReason] = useState('Guardian transfer / relocation');
  const [tcIssuedAt, setTcIssuedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const studentIdsCsv = students.map((s) => s.id).join(',');

  useEffect(() => {
    const ids = studentIdsCsv.split(',').filter(Boolean);
    if (ids.length === 0) {
      setLoadingAudit(false);
      return;
    }
    let cancelled = false;
    setLoadingAudit(true);
    setAuditError(null);

    void (async () => {
      try {
        const res = await fetch('/api/students/removal-audit', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'erp-client',
          },
          body: JSON.stringify({ studentIds: ids }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(data.error || 'Could not audit student records.');
        }
        setProtectedEntries(Array.isArray(data.protectedStudents) ? data.protectedStudents : []);
        setCleanEntries(Array.isArray(data.cleanStudents) ? data.cleanStudents : []);
      } catch (err) {
        if (!cancelled) {
          setAuditError(err instanceof Error ? err.message : 'Failed to audit student records.');
        }
      } finally {
        if (!cancelled) {
          setLoadingAudit(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [studentIdsCsv]);

  const allSelectedIds = students.map((s) => s.id);
  const cleanIds = cleanEntries.map((c) => c.id);
  const protectedIds = protectedEntries.map((p) => p.id);

  const handleConfirmDeleteCleanOnly = async () => {
    if (cleanIds.length === 0 || deleteConfirmText.trim() !== 'DELETE') return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await onBulkDelete(cleanIds);
      if (!res.ok) {
        setActionError(res.error || 'Failed to delete selected students.');
        return;
      }
      const deletedCount = res.deletedIds.length;
      const blockedCount = protectedIds.length + res.blockedIds.length;
      onCompleted({
        deletedIds: res.deletedIds,
        transferredIds: [],
        message:
          blockedCount > 0
            ? `Permanently deleted ${deletedCount} clean student(s). ${blockedCount} student(s) with payments/results were protected.`
            : `Permanently deleted ${deletedCount} student record(s).`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferIds = async (targetIds: string[]) => {
    if (targetIds.length === 0) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await onMarkTransferred(targetIds, tcReason, tcIssuedAt);
      if (!res.ok) {
        setActionError(res.error || 'Failed to mark students as Transferred (TC).');
        return;
      }
      onCompleted({
        deletedIds: [],
        transferredIds: targetIds,
        message: `Issued Transfer Certificate status for ${targetIds.length} student(s). All fee invoices & published results remain preserved.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferProtectedAndDeleteClean = async () => {
    if (deleteConfirmText.trim() !== 'DELETE') return;
    setSubmitting(true);
    setActionError(null);
    try {
      let transferredIds: string[] = [];
      let deletedIds: string[] = [];
      if (protectedIds.length > 0) {
        const tcRes = await onMarkTransferred(protectedIds, tcReason, tcIssuedAt);
        if (!tcRes.ok) {
          setActionError(tcRes.error || 'Failed to move protected students to TC archive.');
          return;
        }
        transferredIds = protectedIds;
      }
      if (cleanIds.length > 0) {
        const delRes = await onBulkDelete(cleanIds);
        if (!delRes.ok) {
          setActionError(delRes.error || 'Protected students moved to TC, but clean deletion failed.');
          return;
        }
        deletedIds = delRes.deletedIds;
      }
      onCompleted({
        deletedIds,
        transferredIds,
        message: `Moved ${transferredIds.length} protected student(s) to TC Archive (records intact) and permanently deleted ${deletedIds.length} clean student(s).`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-surface-container-lowest rounded-3xl max-w-2xl w-full shadow-2xl border border-outline-variant/25 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant/20 flex items-center justify-between bg-surface-container-low/60">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-xl ${
                activeTab === 'tc'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-error-container/30 text-error'
              }`}
            >
              {activeTab === 'tc' ? (
                <FileBadge className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">
                {activeTab === 'tc'
                  ? `Issue Transfer Certificate (${students.length} Selected)`
                  : `Guarded Student Deletion & TC Audit (${students.length} Selected)`}
              </h3>
              <p className="text-xs text-on-surface-variant">
                Students with fee payments or published results are protected from deletion and moved to TC instead.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-surface-container-high text-on-surface-variant cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-3 flex gap-2 border-b border-outline-variant/15 bg-surface-container-low/30">
          <button
            type="button"
            onClick={() => {
              setActiveTab('delete');
              setActionError(null);
            }}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'delete'
                ? 'border-error text-error'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Permanent Delete Audit
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('tc');
              setActionError(null);
            }}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'tc'
                ? 'border-amber-700 text-amber-900'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Issue TC / Mark Transferred
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
          {loadingAudit ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-on-surface-variant">
              <Loader2 className="w-6 h-6 animate-spin text-primary-container" />
              <span className="font-semibold">
                Auditing fee invoices and published exam results across {students.length} student(s)...
              </span>
            </div>
          ) : auditError ? (
            <div className="p-4 rounded-2xl bg-error-container/20 border border-error/30 text-error font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{auditError}</span>
            </div>
          ) : activeTab === 'tc' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Full Financial &amp; Academic History Preserved</span>
                </div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  Marking these <strong>{students.length}</strong> student(s) as{' '}
                  <strong>Transferred (TC)</strong> removes them from active class rosters while keeping 100% of their fee payment receipts, ledger totals, exam marksheets, and published results intact. You can print their official Transfer Certificate from Documents Studio or restore them anytime.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Transfer Reason / Remarks
                  </label>
                  <input
                    type="text"
                    value={tcReason}
                    onChange={(e) => setTcReason(e.target.value)}
                    placeholder="Reason for Transfer Certificate..."
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {TC_REASON_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTcReason(preset)}
                        className="px-2 py-0.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-[10px] font-medium text-on-surface-variant cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    TC Issue Date
                  </label>
                  <input
                    type="date"
                    value={tcIssuedAt}
                    onChange={(e) => setTcIssuedAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-outline-variant/25 overflow-hidden">
                <div className="px-3.5 py-2 bg-surface-container-low font-bold text-on-surface border-b border-outline-variant/20">
                  Students to Mark as Transferred ({students.length})
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-outline-variant/15">
                  {students.map((s) => (
                    <div key={s.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-on-surface">{s.fullName}</span>
                        <span className="ml-2 font-mono text-[11px] text-on-surface-variant tabular-nums">
                          {s.systemId} &bull; Roll #{s.rollNumber}
                        </span>
                      </div>
                      <span className="text-[11px] text-on-surface-variant">
                        {s.className} ({s.sectionName === 'Common' ? 'Combined' : s.sectionName})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Summary Badges */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      Protected (TC Only)
                    </div>
                    <div className="text-[11px] text-amber-900">
                      Has paid fee invoices or published results
                    </div>
                  </div>
                  <span className="text-xl font-bold font-mono tabular-nums text-amber-900">
                    {protectedEntries.length}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
                      Clean (Safe to Delete)
                    </div>
                    <div className="text-[11px] text-rose-900">
                      0 paid invoices &amp; 0 published results
                    </div>
                  </div>
                  <span className="text-xl font-bold font-mono tabular-nums text-rose-900">
                    {cleanEntries.length}
                  </span>
                </div>
              </div>

              {/* Protected List */}
              {protectedEntries.length > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50/50 overflow-hidden">
                  <div className="px-4 py-2.5 bg-amber-100/70 border-b border-amber-200 flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-950 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-amber-700" />
                      Protected Records — Cannot Permanently Delete ({protectedEntries.length})
                    </span>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setActiveTab('tc');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-800 hover:bg-amber-900 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                      Switch to TC Flow
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-amber-200/70">
                    {protectedEntries.map((entry) => (
                      <div key={entry.id} className="px-4 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-on-surface">{entry.fullName}</span>
                          <span className="ml-2 font-mono text-[11px] text-on-surface-variant tabular-nums">
                            {entry.systemId} &bull; {entry.className} Roll #{entry.rollNumber}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-amber-900">
                          {entry.reasons.join(' • ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Clean List */}
              {cleanEntries.length > 0 && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/30 overflow-hidden">
                  <div className="px-4 py-2.5 bg-rose-100/60 border-b border-rose-200 font-bold text-rose-950 flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4 text-rose-700" />
                    Eligible for Permanent Deletion ({cleanEntries.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-rose-200/60">
                    {cleanEntries.map((entry) => (
                      <div key={entry.id} className="px-4 py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-on-surface">{entry.fullName}</span>
                          <span className="ml-2 font-mono text-[11px] text-on-surface-variant tabular-nums">
                            {entry.systemId} &bull; {entry.className} Roll #{entry.rollNumber}
                          </span>
                        </div>
                        <span className="text-[11px] text-rose-800 font-medium">
                          No paid fees or published results
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Confirmation Input for Clean Deletion */}
              {cleanEntries.length > 0 && (
                <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-2">
                  <label className="block font-bold text-on-surface">
                    Type <span className="font-mono text-error">DELETE</span> to permanently erase{' '}
                    {cleanEntries.length} clean student record(s)
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE to confirm permanent removal"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/40 font-mono text-xs"
                  />
                  {protectedEntries.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <input
                        type="text"
                        value={tcReason}
                        onChange={(e) => setTcReason(e.target.value)}
                        placeholder="TC Reason for protected students"
                        className="px-3 py-1.5 rounded-xl bg-white border border-outline-variant/30 text-xs"
                      />
                      <input
                        type="date"
                        value={tcIssuedAt}
                        onChange={(e) => setTcIssuedAt(e.target.value)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-outline-variant/30 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {actionError && (
            <div className="p-3 rounded-xl bg-error-container/20 border border-error/30 text-error font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-outline-variant/20 bg-surface-container-low/50 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>

          {!loadingAudit && !auditError && activeTab === 'tc' && (
            <button
              type="button"
              disabled={submitting || allSelectedIds.length === 0}
              onClick={() => void handleTransferIds(allSelectedIds)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileBadge className="w-4 h-4" />}
              <span>Issue TC &amp; Move to Archive ({allSelectedIds.length})</span>
            </button>
          )}

          {!loadingAudit && !auditError && activeTab === 'delete' && (
            <>
              {protectedEntries.length > 0 && cleanEntries.length === 0 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActiveTab('tc')}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-sm"
                >
                  <FileBadge className="w-4 h-4" />
                  <span>Move {protectedEntries.length} Student(s) to TC Archive Instead</span>
                </button>
              )}

              {protectedEntries.length > 0 && cleanEntries.length > 0 && (
                <button
                  type="button"
                  disabled={submitting || deleteConfirmText.trim() !== 'DELETE'}
                  onClick={() => void handleTransferProtectedAndDeleteClean()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-sm"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
                  <span>
                    TC Protected ({protectedEntries.length}) &amp; Delete Clean ({cleanEntries.length})
                  </span>
                </button>
              )}

              {cleanEntries.length > 0 && (
                <button
                  type="button"
                  disabled={submitting || deleteConfirmText.trim() !== 'DELETE'}
                  onClick={() => void handleConfirmDeleteCleanOnly()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-error hover:bg-error/90 disabled:opacity-45 text-on-error text-xs font-bold cursor-pointer shadow-sm"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>
                    Permanently Delete Clean ({cleanEntries.length})
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
