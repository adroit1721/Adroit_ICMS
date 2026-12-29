'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  RefreshCw,
  XCircle,
  Lock,
  AlertCircle,
} from 'lucide-react';

interface LeaveRequestItem {
  id: string;
  studentId: string;
  studentName: string;
  rollNumber?: string;
  className: string;
  group: string;
  sectionName: string;
  shift: string;
  startDate: string;
  endDate: string;
  totalWorkingDays: number;
  reason: string;
  attachmentNote?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewedBy?: string;
  reviewRemark?: string;
  requiresAdminForPastDates?: boolean;
  createdAt: string;
}

interface LeaveRequestsPanelProps {
  mode: 'admin' | 'teacher';
}

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-900 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  cancelled: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function LeaveRequestsPanel({ mode }: LeaveRequestsPanelProps) {
  const [filterStatus, setFilterStatus] = useState<'pending' | 'all' | 'approved' | 'rejected'>(
    'pending'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = filterStatus === 'all' ? '' : `?status=${filterStatus}`;
      const res = await fetch(`/api/leave-requests${qs}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load leave requests.');
        setRequests([]);
        return;
      }
      setRequests(Array.isArray(data.requests) ? data.requests : []);
    } catch {
      setError('Network error while loading leave requests.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleDecision = async (reqItem: LeaveRequestItem, action: 'approve' | 'reject') => {
    setBusyId(reqItem.id);
    setNotice(null);
    try {
      const res = await fetch('/api/leave-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({
          action,
          requestId: reqItem.id,
          reviewRemark: (remarkDrafts[reqItem.id] || '').trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not update leave request.');
        return;
      }
      setNotice(
        action === 'approve'
          ? `Approved leave for ${reqItem.studentName}. Attendance marked as Leave (LV) for ${data.syncedDays ?? reqItem.totalWorkingDays} working day(s).`
          : `Rejected leave request for ${reqItem.studentName}.`
      );
      loadRequests();
    } catch {
      setError('Network error while updating leave request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-primary-container" />
            <span>Student Leave Requests</span>
          </h2>
          <p className="text-xs text-on-surface-variant">
            Approving a request automatically marks Leave (LV) on matching working dates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={filterStatus}
            onChange={(e) =>
              setFilterStatus(e.target.value as 'pending' | 'all' | 'approved' | 'rejected')
            }
            className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
          >
            <option value="pending">Pending Only</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All Requests</option>
          </select>
          <button
            type="button"
            onClick={loadRequests}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading leave requests...</span>
          </div>
        ) : requests.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <p className="text-sm font-bold text-on-surface">No leave requests found</p>
            <p className="text-xs text-on-surface-variant">
              Student applications submitted from the Student Portal will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {requests.map((item) => {
              const lockedPastForTeacher =
                mode === 'teacher' && item.status === 'pending' && item.requiresAdminForPastDates;
              return (
                <div key={item.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-on-surface">
                          {item.studentName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${
                            STATUS_STYLE[item.status] || STATUS_STYLE.pending
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant tabular-nums mt-0.5">
                        {item.className} · Sec {item.sectionName} · Roll {item.rollNumber || '—'} ·{' '}
                        {item.startDate} to {item.endDate} ({item.totalWorkingDays} working day(s))
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-on-surface bg-surface-container-low/60 border border-outline-variant/20 rounded-xl p-3">
                    {item.reason}
                    {item.attachmentNote ? (
                      <span className="block text-[11px] text-on-surface-variant mt-1">
                        Reference: {item.attachmentNote}
                      </span>
                    ) : null}
                  </p>

                  {item.status !== 'pending' ? (
                    <p className="text-[11px] text-on-surface-variant">
                      Reviewed by <strong>{item.reviewedBy || 'Staff'}</strong>
                      {item.reviewRemark ? ` — "${item.reviewRemark}"` : ''}
                    </p>
                  ) : lockedPastForTeacher ? (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Includes past dates — Requires Admin or Institute Manager approval.
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        type="text"
                        value={remarkDrafts[item.id] || ''}
                        onChange={(e) =>
                          setRemarkDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Optional review remark..."
                        maxLength={200}
                        className="flex-1 px-3 py-2 rounded-xl bg-white border border-outline-variant/30 text-xs"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDecision(item, 'approve')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDecision(item, 'reject')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
