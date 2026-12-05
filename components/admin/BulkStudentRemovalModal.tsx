'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  FileBadge,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { Student } from '@/lib/types';
import { useERPStore } from '@/lib/store';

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
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [tcReason, setTcReason] = useState('Guardian transfer / relocation');
  const [tcIssuedAt, setTcIssuedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { state } = useERPStore();
  const { markEntries, invoices } = state;

  const studentIds = students.map((s) => s.id);

  const studentsWithResultsOrInvoices = students.filter((s) => {
    const hasRes = markEntries.some((m) => m.studentId === s.id);
    const hasInv = invoices.some((i) => i.studentId === s.id);
    return hasRes || hasInv;
  });

  const handleConfirmDelete = async () => {
    if (studentIds.length === 0 || deleteConfirmText.trim() !== 'DELETE') return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await onBulkDelete(studentIds);
      if (!res.ok) {
        setActionError(res.error || 'Failed to delete selected students.');
        return;
      }
      onCompleted({
        deletedIds: res.deletedIds,
        transferredIds: [],
        message: `Permanently deleted ${res.deletedIds.length} student record(s).`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferIds = async () => {
    if (studentIds.length === 0) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await onMarkTransferred(studentIds, tcReason, tcIssuedAt);
      if (!res.ok) {
        setActionError(res.error || 'Failed to mark students as Transferred (TC).');
        return;
      }
      onCompleted({
        deletedIds: [],
        transferredIds: studentIds,
        message: `Issued Transfer Certificate status for ${studentIds.length} student(s).`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-surface-container-lowest rounded-3xl max-w-xl w-full shadow-2xl border border-outline-variant/25 overflow-hidden flex flex-col max-h-[90vh]">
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
                <Trash2 className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">
                {activeTab === 'tc'
                  ? `Issue Transfer Certificate (${students.length} Selected)`
                  : `Permanent Student Deletion (${students.length} Selected)`}
              </h3>
              <p className="text-xs text-on-surface-variant">
                Admin control: complete power to delete or issue TC for selected student records.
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
            Permanent Deletion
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
          {activeTab === 'tc' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                <div className="font-bold">Transfer Certificate (TC) Issuance</div>
                <p className="text-[11px] text-amber-900 leading-relaxed">
                  Marking these <strong>{students.length}</strong> student(s) as{' '}
                  <strong>Transferred (TC)</strong> moves them to the TC Register while preserving their past records.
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
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 space-y-1">
                <div className="font-bold">Confirm Permanent Deletion</div>
                <p className="text-[11px] text-rose-900 leading-relaxed">
                  You are about to permanently delete <strong>{students.length}</strong> student record(s). This action is controlled by admin instinct and cannot be undone.
                </p>
              </div>

              {studentsWithResultsOrInvoices.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-[11px]">
                    <span className="font-bold block">Active Records Notice ({studentsWithResultsOrInvoices.length} student(s))</span>
                    <p className="text-amber-900 leading-relaxed">
                      Some or all selected students have published exam results or fee invoices attached. As an admin, you can proceed with permanent deletion freely; associated records and invoices will be cleaned up automatically.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-outline-variant/25 overflow-hidden">
                <div className="px-3.5 py-2 bg-surface-container-low font-bold text-on-surface border-b border-outline-variant/20">
                  Selected Students ({students.length})
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-outline-variant/15">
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

              <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-2">
                <label className="block font-bold text-on-surface">
                  Type <span className="font-mono text-error">DELETE</span> to confirm permanent removal
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="Type DELETE to confirm"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-outline-variant/40 font-mono text-xs"
                />
              </div>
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
        <div className="px-6 py-4 border-t border-outline-variant/20 bg-surface-container-low/50 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>

          {activeTab === 'tc' ? (
            <button
              type="button"
              disabled={submitting || studentIds.length === 0}
              onClick={() => void handleTransferIds()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileBadge className="w-4 h-4" />}
              <span>Issue TC &amp; Move to Archive ({studentIds.length})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || deleteConfirmText.trim() !== 'DELETE'}
              onClick={() => void handleConfirmDelete()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-error hover:bg-error/90 disabled:opacity-45 text-on-error text-xs font-bold cursor-pointer shadow-sm"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              <span>Permanently Delete ({studentIds.length})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
