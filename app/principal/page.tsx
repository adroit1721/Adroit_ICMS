'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  CheckCircle2,
  DollarSign,
  FileText,
  LogOut,
  Megaphone,
  RefreshCw,
  Search,
  Shield,
  Users,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';

interface ExecutiveDashboardData {
  timestamp: string;
  metrics: {
    totalStudents: number;
    attendance: {
      markedTotal: number;
      presentCount: number;
      absentCount: number;
      lateCount: number;
      leaveCount: number;
      attendancePercentage: number;
    };
    finance: {
      totalInvoiced: number;
      totalCollected: number;
      totalOutstanding: number;
      todayCollected: number;
    };
    approvalsCount: number;
  };
  pendingLeaves: Array<{
    _id?: string;
    id: string;
    studentName: string;
    className: string;
    sectionName?: string;
    startDate: string;
    endDate: string;
    reason: string;
    status: string;
  }>;
  pendingAdmissions: Array<{
    _id?: string;
    id: string;
    fullName: string;
    className: string;
    submittedAt: string;
  }>;
  recentNotices: Array<{
    id: string;
    title: string;
    date: string;
    badge: string;
    author?: string;
  }>;
  recentAuditLogs: Array<{
    _id?: string;
    action?: string;
    details?: string;
    timestamp?: string;
    userName?: string;
  }>;
}

export default function PrincipalDashboardPage() {
  const [data, setData] = useState<ExecutiveDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'pulse' | 'attendance' | 'finance' | 'approvals' | 'broadcast'>('pulse');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Broadcast form state
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastContent, setBroadcastContent] = useState('');
  const [broadcastBadge, setBroadcastBadge] = useState('New');
  const [broadcasting, setBroadcasting] = useState(false);

  const fetchDashboard = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/principal/dashboard', { credentials: 'include' });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to load principal executive data.');
      } else {
        setData(json);
        setError(null);
      }
    } catch {
      setError('Network error connecting to Principal API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDashboard();
  }, []);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleLeaveAction = async (leaveId: string, status: 'approved' | 'rejected') => {
    try {
      const res = await fetch('/api/principal/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ actionType: 'review_leave', leaveId, status }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Action failed.');
      } else {
        showToast(json.message);
        void fetchDashboard();
      }
    } catch {
      showToast('Network error during review.');
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle || !broadcastContent) return;
    setBroadcasting(true);
    try {
      const res = await fetch('/api/principal/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          actionType: 'broadcast_notice',
          title: broadcastTitle,
          content: broadcastContent,
          badge: broadcastBadge,
          targetRole: 'All',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Broadcast failed.');
      } else {
        showToast('Broadcast notice published successfully.');
        setBroadcastTitle('');
        setBroadcastContent('');
        void fetchDashboard();
      }
    } finally {
      setBroadcasting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col font-sans">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 bg-surface-container border-b border-outline-variant/20 px-4 lg:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary flex items-center justify-center font-bold text-lg shadow-sm">
            H
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight">Head of Institution Executive Suite</h1>
              <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-wider">
                Principal Portal
              </span>
            </div>
            <p className="text-xs text-on-surface-variant">
              Real-time Institute Pulse, Attendance &amp; Executive Approvals Inbox
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchDashboard()}
            className="p-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Refresh Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sync</span>
          </button>
          <Link
            href="/custom/admin/login"
            className="px-3 py-2 rounded-xl bg-surface-container-high hover:bg-error/10 text-on-surface hover:text-error text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Exit Portal</span>
          </Link>
        </div>
      </header>

      {/* Toast Feedback */}
      {feedback && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl bg-surface-container-highest text-on-surface border border-outline-variant/30 shadow-xl flex items-center gap-2.5 animate-bounce">
          <CheckCircle2 className="w-5 h-5 text-primary" />
          <span className="text-xs font-semibold">{feedback}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="bg-surface-container-low border-b border-outline-variant/15 px-4 lg:px-8 flex overflow-x-auto no-scrollbar">
        <div className="flex space-x-1 py-2">
          {[
            { id: 'pulse', label: 'Institute Pulse', icon: Award },
            { id: 'attendance', label: "Today's Attendance", icon: Users },
            { id: 'finance', label: 'Finance & Cashbook', icon: DollarSign },
            {
              id: 'approvals',
              label: `Approvals Inbox (${data?.pendingLeaves?.length || 0})`,
              icon: FileText,
            },
            { id: 'broadcast', label: 'Broadcast & Audit', icon: Megaphone },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-primary-container text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Body */}
      <main className="flex-1 p-4 lg:p-8 max-w-7xl mx-auto w-full">
        {loading && !data && (
          <div className="flex flex-col items-center justify-center py-20 text-on-surface-variant">
            <RefreshCw className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="text-sm font-semibold">Loading Principal Executive Suite...</p>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-error/10 border border-error/30 text-error text-xs font-semibold flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            {error}
          </div>
        )}

        {data && (
          <>
            {/* TAB 1: PULSE */}
            {activeTab === 'pulse' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 shadow-sm">
                    <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                      Active Student Roll
                    </span>
                    <div className="text-3xl font-extrabold text-on-surface mt-1">
                      {data.metrics.totalStudents.toLocaleString()}
                    </div>
                    <span className="text-[11px] text-primary font-medium mt-1 inline-block">
                      Enrolled &amp; Verified
                    </span>
                  </div>

                  <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 shadow-sm">
                    <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                      Today&apos;s Attendance Rate
                    </span>
                    <div className="text-3xl font-extrabold text-on-surface mt-1">
                      {data.metrics.attendance.attendancePercentage}%
                    </div>
                    <span className="text-[11px] text-on-surface-variant font-medium mt-1 inline-block">
                      {data.metrics.attendance.presentCount} Present / {data.metrics.attendance.absentCount} Absent
                    </span>
                  </div>

                  <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 shadow-sm">
                    <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                      Month Collections
                    </span>
                    <div className="text-3xl font-extrabold text-on-surface mt-1">
                      ৳{data.metrics.finance.totalCollected.toLocaleString()}
                    </div>
                    <span className="text-[11px] text-emerald-600 font-medium mt-1 inline-block">
                      ৳{data.metrics.finance.todayCollected.toLocaleString()} collected today
                    </span>
                  </div>

                  <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 shadow-sm">
                    <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                      Pending Approvals
                    </span>
                    <div className="text-3xl font-extrabold text-error mt-1">
                      {data.metrics.approvalsCount}
                    </div>
                    <span className="text-[11px] text-on-surface-variant font-medium mt-1 inline-block">
                      Leave requests &amp; admissions
                    </span>
                  </div>
                </div>

                {/* Recent Notices Ticker & Quick Summary */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-primary" />
                      Active Institute Notices
                    </h3>
                    <div className="space-y-3">
                      {data.recentNotices.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">No active notices found.</p>
                      ) : (
                        data.recentNotices.slice(0, 5).map((n) => (
                          <div key={n.id} className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/10 flex items-center justify-between">
                            <div>
                              <p className="text-xs font-bold text-on-surface">{n.title}</p>
                              <span className="text-[10px] text-on-surface-variant">{n.date}</span>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                              {n.badge}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface flex items-center gap-2">
                      <Shield className="w-4 h-4 text-primary" />
                      Recent Executive Audit Logs
                    </h3>
                    <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                      {data.recentAuditLogs.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">No recent audit logs.</p>
                      ) : (
                        data.recentAuditLogs.map((log, idx) => (
                          <div key={idx} className="text-xs border-b border-outline-variant/10 pb-2">
                            <div className="flex justify-between font-semibold text-on-surface">
                              <span>{log.action || 'System Action'}</span>
                              <span className="text-[10px] text-on-surface-variant font-mono">
                                {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ''}
                              </span>
                            </div>
                            <p className="text-[11px] text-on-surface-variant mt-0.5">{log.details || log.userName || ''}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ATTENDANCE */}
            {activeTab === 'attendance' && (
              <div className="space-y-6">
                <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                    Today&apos;s Attendance Breakdown ({new Date().toLocaleDateString()})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/10">
                      <span className="text-xs text-on-surface-variant">Total Marked</span>
                      <p className="text-2xl font-bold mt-1">{data.metrics.attendance.markedTotal}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      <span className="text-xs text-emerald-700 font-semibold">Present</span>
                      <p className="text-2xl font-bold text-emerald-600 mt-1">{data.metrics.attendance.presentCount}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-error/10 border border-error/20">
                      <span className="text-xs text-error font-semibold">Absent</span>
                      <p className="text-2xl font-bold text-error mt-1">{data.metrics.attendance.absentCount}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
                      <span className="text-xs text-amber-700 font-semibold">Late / Leave</span>
                      <p className="text-2xl font-bold text-amber-600 mt-1">
                        {data.metrics.attendance.lateCount + data.metrics.attendance.leaveCount}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: FINANCE */}
            {activeTab === 'finance' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
                    <span className="text-xs font-semibold text-on-surface-variant">Total Invoiced Dues</span>
                    <p className="text-3xl font-extrabold mt-1">৳{data.metrics.finance.totalInvoiced.toLocaleString()}</p>
                  </div>
                  <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
                    <span className="text-xs font-semibold text-on-surface-variant">Total Collected</span>
                    <p className="text-3xl font-extrabold text-emerald-600 mt-1">
                      ৳{data.metrics.finance.totalCollected.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
                    <span className="text-xs font-semibold text-on-surface-variant">Outstanding Arrears</span>
                    <p className="text-3xl font-extrabold text-error mt-1">
                      ৳{data.metrics.finance.totalOutstanding.toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: APPROVALS */}
            {activeTab === 'approvals' && (
              <div className="space-y-6">
                <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                    Pending Student Leave Requests ({data.pendingLeaves.length})
                  </h3>
                  <div className="space-y-3">
                    {data.pendingLeaves.length === 0 ? (
                      <p className="text-xs text-on-surface-variant">No pending leave requests requiring principal review.</p>
                    ) : (
                      data.pendingLeaves.map((lr) => (
                        <div key={lr.id || lr._id} className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-xs">{lr.studentName}</span>
                              <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">
                                {lr.className} ({lr.sectionName || 'A'})
                              </span>
                            </div>
                            <p className="text-xs text-on-surface-variant mt-1">
                              {lr.startDate} to {lr.endDate} &bull; &ldquo;{lr.reason}&rdquo;
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleLeaveAction(lr.id || lr._id || '', 'approved')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleLeaveAction(lr.id || lr._id || '', 'rejected')}
                              className="px-3 py-1.5 rounded-lg bg-error text-on-error text-xs font-bold hover:bg-error/90 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: BROADCAST */}
            {activeTab === 'broadcast' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-primary" />
                    Publish Executive Broadcast Notice
                  </h3>
                  <form onSubmit={handleBroadcastSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">Notice Title</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Urgent Principal Meeting / Holiday Notice"
                        value={broadcastTitle}
                        onChange={(e) => setBroadcastTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">Badge Category</label>
                      <select
                        value={broadcastBadge}
                        onChange={(e) => setBroadcastBadge(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                      >
                        <option value="New">New</option>
                        <option value="Exam">Exam</option>
                        <option value="Results">Results</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">Notice Content</label>
                      <textarea
                        required
                        rows={4}
                        placeholder="Type announcement details for teachers, students & parents..."
                        value={broadcastContent}
                        onChange={(e) => setBroadcastContent(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={broadcasting}
                      className="w-full py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold text-xs cursor-pointer shadow-sm"
                    >
                      {broadcasting ? 'Publishing...' : 'Publish Broadcast Notice'}
                    </button>
                  </form>
                </div>

                <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                    Executive Portal Guide
                  </h3>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    This executive mobile &amp; web app provides the Head of Institution with real-time operational visibility.
                    Monitor attendance percentages, institute fee collections, approve multi-day student leave requests, and broadcast
                    instant notices across the ERP ecosystem.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
