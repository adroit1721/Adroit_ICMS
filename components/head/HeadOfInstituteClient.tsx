'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  LogOut,
  Megaphone,
  RefreshCw,
  Shield,
  Users,
  Wallet,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ExecutiveDashboardData {
  timestamp: string;
  todayDateBD: string;
  schoolName: string;
  actor: {
    actorType: 'admin' | 'teacher';
    displayName: string;
    roleLabel: string;
    isSuperAdmin: boolean;
  };
  metrics: {
    totalStudents: number;
    attendance: {
      markedTotal: number;
      presentCount: number;
      absentCount: number;
      lateCount: number;
      leaveCount: number;
      attendancePercentage: number;
      sheetsSubmittedToday: number;
      classBreakdown: Array<{
        className: string;
        sectionName: string;
        shift: string;
        present: number;
        absent: number;
        late: number;
        leave: number;
        total: number;
      }>;
    };
    finance: {
      totalInvoiced: number;
      totalCollected: number;
      totalWaived: number;
      totalOutstanding: number;
      todayCollected: number;
      monthCollected: number;
      ledgerEntryCount: number;
    };
    approvalsCount: number;
  };
  pendingLeaves: Array<{
    id: string;
    studentId: string;
    studentName: string;
    className: string;
    sectionName?: string;
    shift?: string;
    fromDate: string;
    toDate: string;
    reason: string;
    status: string;
  }>;
  pendingAdmissions: Array<{
    id: string;
    fullName: string;
    targetClass: string;
    submittedAt: string;
    status: string;
  }>;
  recentNotices: Array<{
    id: string;
    title: string;
    publishDate: string;
    badge: string;
    category: string;
    description: string;
  }>;
  recentAuditLogs: Array<{
    id: string;
    action: string;
    summary: string;
    actorName: string;
    actorRole: string;
    timestamp: string;
  }>;
}

interface HeadOfInstituteClientProps {
  mode: 'dashboard' | 'signin';
  schoolName: string;
  initialActor?: {
    actorType: 'admin' | 'teacher';
    displayName: string;
    roleLabel: string;
    isSuperAdmin: boolean;
  } | null;
}

export default function HeadOfInstituteClient({
  mode,
  schoolName,
  initialActor,
}: HeadOfInstituteClientProps) {
  const [viewMode, setViewMode] = useState<'dashboard' | 'signin'>(mode);
  const [data, setData] = useState<ExecutiveDashboardData | null>(null);
  const [loading, setLoading] = useState(mode === 'dashboard');
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'pulse' | 'attendance' | 'finance' | 'approvals' | 'broadcast'
  >('pulse');
  const [feedback, setFeedback] = useState<string | null>(null);

  // PWA install prompt state
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);

  // Broadcast form
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastContent, setBroadcastContent] = useState('');
  const [broadcastBadge, setBroadcastBadge] = useState<'New' | 'Exam' | 'Results' | 'Notice'>('Notice');
  const [broadcastCategory, setBroadcastCategory] = useState<
    'all' | 'academic' | 'admissions' | 'examinations'
  >('all');
  const [broadcasting, setBroadcasting] = useState(false);

  // Sign-in form (reuses existing Teacher ID / Admin credentials via /api/auth/login)
  const [loginPortal, setLoginPortal] = useState<'teacher' | 'admin'>('teacher');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/head-of-institute/dashboard', {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Unable to load Head of Institute data.');
      } else {
        setData(json as ExecutiveDashboardData);
        setError(null);
      }
    } catch {
      setError('Network error connecting to Head of Institute API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'dashboard') {
      void fetchDashboard();
    }
  }, [viewMode, fetchDashboard]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        showToast('Head of Institute App installed.');
      }
      setDeferredPrompt(null);
      return;
    }
    setShowIosHint((v) => !v);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSigningIn(true);
    try {
      const payload =
        loginPortal === 'teacher'
          ? { portal: 'teacher', identifier: identifier.trim(), password, rememberMe: true }
          : { portal: 'admin', username: identifier.trim(), password, rememberMe: true };

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setLoginError(json.error || 'Invalid credentials.');
        return;
      }

      // Confirm this signed-in account actually holds Head of Institute access
      const checkRes = await fetch('/api/head-of-institute/dashboard', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!checkRes.ok) {
        setLoginError(
          'Your account does not currently have Head of Institute access. Ask Super Admin to assign it in Settings & Users.'
        );
        return;
      }
      const dashJson = await checkRes.json();
      setData(dashJson as ExecutiveDashboardData);
      setViewMode('dashboard');
      setError(null);
    } catch {
      setLoginError('Network error while signing in.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-requested-with': 'erp-client' },
    }).catch(() => undefined);
    window.location.href = '/teacher/login';
  };

  const handleLeaveAction = async (leaveId: string, status: 'approved' | 'rejected') => {
    try {
      const res = await fetch('/api/head-of-institute/actions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({ actionType: 'review_leave', leaveId, status }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Could not update leave request.');
      } else {
        showToast(json.message);
        void fetchDashboard();
      }
    } catch {
      showToast('Network error during leave review.');
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastContent.trim()) return;
    setBroadcasting(true);
    try {
      const res = await fetch('/api/head-of-institute/actions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          actionType: 'broadcast_notice',
          title: broadcastTitle.trim(),
          content: broadcastContent.trim(),
          badge: broadcastBadge,
          category: broadcastCategory,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Could not publish notice.');
      } else {
        showToast(json.message || 'Notice published.');
        setBroadcastTitle('');
        setBroadcastContent('');
        void fetchDashboard();
      }
    } finally {
      setBroadcasting(false);
    }
  };

  if (viewMode === 'signin') {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-outline-variant/25 shadow-xl p-6 sm:p-8 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-primary-container text-on-primary flex items-center justify-center mx-auto">
              <Shield className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-on-surface">Head of Institute</h1>
            <p className="text-xs text-on-surface-variant">
              {schoolName} · Sign in with your existing{' '}
              {loginPortal === 'teacher' ? 'Teacher ID or Email & Password' : 'Admin credentials'}.
              No separate password is required.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-low border border-outline-variant/20">
            <button
              type="button"
              onClick={() => {
                setLoginPortal('teacher');
                setLoginError(null);
              }}
              className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                loginPortal === 'teacher'
                  ? 'bg-primary-container text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Teacher Login
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginPortal('admin');
                setLoginError(null);
              }}
              className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                loginPortal === 'admin'
                  ? 'bg-primary-container text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Admin Login
            </button>
          </div>

          <form onSubmit={handleSignIn} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                {loginPortal === 'teacher' ? 'Teacher / Staff ID or Email' : 'Admin Username'}
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={loginPortal === 'teacher' ? 'e.g. RHHSTID001 or email' : 'Admin ID'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Password / PIN
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your existing password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
              />
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-xs font-semibold flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold text-sm cursor-pointer disabled:opacity-60"
            >
              {signingIn ? 'Verifying Access...' : 'Continue to Head of Institute'}
            </button>
          </form>

          <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleInstallClick}
              className="text-xs font-semibold text-primary inline-flex items-center gap-1.5 cursor-pointer hover:underline"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
            <span className="text-[11px] text-on-surface-variant">Private Invite Access</span>
          </div>

          {showIosHint && (
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25 text-[11px] text-on-surface-variant">
              On iPhone/iPad Safari, tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.
              On Android Chrome, open browser menu → <strong>Install app</strong>.
            </div>
          )}
        </div>
      </div>
    );
  }

  const actor = data?.actor || initialActor;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-outline-variant/20 px-4 lg:px-8 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
                {data?.schoolName || schoolName}
              </h1>
              <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-wider shrink-0">
                {actor?.roleLabel || 'Head of Institute'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant truncate">
              {actor?.displayName || 'Executive'} · Head of Institute Suite
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {actor?.actorType === 'teacher' && (
            <Link
              href="/teacher/dashboard"
              className="px-3 py-2 rounded-xl bg-secondary text-on-secondary hover:bg-secondary/90 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Switch to Teacher Mode"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Teacher Mode</span>
            </Link>
          )}

          {actor?.actorType === 'admin' && (
            <Link
              href="/custom/admin"
              className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin Console</span>
            </Link>
          )}

          <button
            type="button"
            onClick={handleInstallClick}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="Install Head of Institute App"
          >
            <Download className="w-4 h-4" />
            <span className="hidden md:inline">Install App</span>
          </button>

          <button
            type="button"
            onClick={() => void fetchDashboard()}
            className="p-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {showIosHint && (
        <div className="bg-surface-container-low border-b border-outline-variant/20 px-4 lg:px-8 py-2.5 text-xs text-on-surface-variant flex items-center justify-between gap-2">
          <span>
            Install as a private app: on iPhone/iPad Safari tap <strong>Share → Add to Home Screen</strong>.
            On Android Chrome tap <strong>Menu → Install app</strong>.
          </span>
          <button
            type="button"
            onClick={() => setShowIosHint(false)}
            className="text-primary font-bold cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {feedback && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl bg-slate-900 text-white shadow-xl flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Tabs */}
      <nav className="bg-surface-container-low border-b border-outline-variant/15 px-4 lg:px-8 flex overflow-x-auto">
        <div className="flex gap-1 py-2">
          {[
            { id: 'pulse' as const, label: 'Institute Pulse', icon: Award },
            { id: 'attendance' as const, label: "Today's Attendance", icon: Users },
            { id: 'finance' as const, label: 'Finance Summary', icon: Wallet },
            {
              id: 'approvals' as const,
              label: `Approvals (${data?.metrics.approvalsCount ?? 0})`,
              icon: FileText,
            },
            { id: 'broadcast' as const, label: 'Broadcast & Audit', icon: Megaphone },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === id
                  ? 'bg-primary-container text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Content */}
      <main className="flex-1 p-4 lg:p-8 max-w-7xl mx-auto w-full space-y-6">
        {loading && !data && (
          <div className="flex flex-col items-center justify-center py-20 text-on-surface-variant">
            <RefreshCw className="w-7 h-7 animate-spin text-primary mb-3" />
            <p className="text-sm font-semibold">Loading Head of Institute overview...</p>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-error/10 border border-error/30 text-error text-xs font-semibold flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {data && activeTab === 'pulse' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-white border border-outline-variant/20">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Active Students
                </span>
                <div className="text-3xl font-extrabold text-on-surface mt-1 tabular-nums">
                  {data.metrics.totalStudents.toLocaleString()}
                </div>
                <span className="text-[11px] text-primary font-medium mt-1 inline-block">
                  Enrolled &amp; Active
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-outline-variant/20">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Today&apos;s Attendance
                </span>
                <div className="text-3xl font-extrabold text-on-surface mt-1 tabular-nums">
                  {data.metrics.attendance.attendancePercentage}%
                </div>
                <span className="text-[11px] text-on-surface-variant font-medium mt-1 inline-block">
                  {data.metrics.attendance.presentCount} P · {data.metrics.attendance.absentCount} A ·{' '}
                  {data.metrics.attendance.lateCount} L · {data.metrics.attendance.leaveCount} LV
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-outline-variant/20">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Collected This Month
                </span>
                <div className="text-3xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                  ৳{data.metrics.finance.monthCollected.toLocaleString()}
                </div>
                <span className="text-[11px] text-on-surface-variant font-medium mt-1 inline-block">
                  ৳{data.metrics.finance.todayCollected.toLocaleString()} collected today
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-outline-variant/20">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Pending Approvals
                </span>
                <div className="text-3xl font-extrabold text-error mt-1 tabular-nums">
                  {data.metrics.approvalsCount}
                </div>
                <span className="text-[11px] text-on-surface-variant font-medium mt-1 inline-block">
                  {data.pendingLeaves.length} leaves · {data.pendingAdmissions.length} admissions
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-4">
                <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-primary" />
                  <span>Recent Notices</span>
                </h3>
                <div className="space-y-2.5">
                  {data.recentNotices.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">No notices published yet.</p>
                  ) : (
                    data.recentNotices.slice(0, 5).map((n) => (
                      <div
                        key={n.id}
                        className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/15 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-on-surface truncate">{n.title}</p>
                          <span className="text-[10px] text-on-surface-variant">{n.publishDate}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold shrink-0">
                          {n.badge}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-4">
                <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface flex items-center gap-2">
                  <Shield className="w-4 h-4 text-primary" />
                  <span>Recent Activity Log</span>
                </h3>
                <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                  {data.recentAuditLogs.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">No recent audit logs.</p>
                  ) : (
                    data.recentAuditLogs.map((log) => (
                      <div key={log.id} className="text-xs border-b border-outline-variant/15 pb-2">
                        <div className="flex justify-between gap-2 font-semibold text-on-surface">
                          <span className="truncate">{log.summary}</span>
                          <span className="text-[10px] text-on-surface-variant font-mono shrink-0">
                            {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5">
                          {log.actorName} ({log.actorRole})
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {data && activeTab === 'attendance' && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                  Today&apos;s Attendance ({data.todayDateBD})
                </h3>
                <span className="text-xs font-semibold text-on-surface-variant">
                  {data.metrics.attendance.sheetsSubmittedToday} sheet(s) submitted
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/15">
                  <span className="text-xs text-on-surface-variant">Total Marked</span>
                  <p className="text-2xl font-bold mt-1 tabular-nums">
                    {data.metrics.attendance.markedTotal}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-xs text-emerald-800 font-semibold">Present</span>
                  <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {data.metrics.attendance.presentCount}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-red-50 border border-red-200">
                  <span className="text-xs text-red-800 font-semibold">Absent</span>
                  <p className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
                    {data.metrics.attendance.absentCount}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-xs text-amber-800 font-semibold">Late / Leave</span>
                  <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                    {data.metrics.attendance.lateCount + data.metrics.attendance.leaveCount}
                  </p>
                </div>
              </div>

              {data.metrics.attendance.classBreakdown.length > 0 && (
                <div className="overflow-x-auto pt-2">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low text-on-surface-variant">
                        <th className="py-2.5 px-3 font-semibold">Class &amp; Section</th>
                        <th className="py-2.5 px-3 font-semibold">Shift</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Present</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Absent</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Late</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Leave</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {data.metrics.attendance.classBreakdown.map((row) => {
                        const rate =
                          row.total > 0 ? Math.round(((row.present + row.late) / row.total) * 100) : 0;
                        return (
                          <tr key={`${row.className}-${row.sectionName}-${row.shift}`}>
                            <td className="py-2.5 px-3 font-bold">
                              {row.className} · Sec {row.sectionName}
                            </td>
                            <td className="py-2.5 px-3 text-on-surface-variant">{row.shift}</td>
                            <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 tabular-nums">
                              {row.present}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-red-700 tabular-nums">
                              {row.absent}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">{row.late}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums">{row.leave}</td>
                            <td className="py-2.5 px-3 text-right font-bold tabular-nums">{rate}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {data && activeTab === 'finance' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20">
              <span className="text-xs font-semibold text-on-surface-variant">Total Invoiced</span>
              <p className="text-2xl font-extrabold mt-1 tabular-nums">
                ৳{data.metrics.finance.totalInvoiced.toLocaleString()}
              </p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20">
              <span className="text-xs font-semibold text-on-surface-variant">Total Collected</span>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                ৳{data.metrics.finance.totalCollected.toLocaleString()}
              </p>
              <span className="text-[11px] text-on-surface-variant mt-1 inline-block">
                Today: ৳{data.metrics.finance.todayCollected.toLocaleString()}
              </span>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20">
              <span className="text-xs font-semibold text-on-surface-variant">Waivers Granted</span>
              <p className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
                ৳{data.metrics.finance.totalWaived.toLocaleString()}
              </p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20">
              <span className="text-xs font-semibold text-on-surface-variant">Outstanding Arrears</span>
              <p className="text-2xl font-extrabold text-error mt-1 tabular-nums">
                ৳{data.metrics.finance.totalOutstanding.toLocaleString()}
              </p>
            </div>
          </div>
        )}

        {data && activeTab === 'approvals' && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                Pending Student Leave Requests ({data.pendingLeaves.length})
              </h3>
              <div className="space-y-3">
                {data.pendingLeaves.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    No pending leave requests awaiting executive approval.
                  </p>
                ) : (
                  data.pendingLeaves.map((lr) => (
                    <div
                      key={lr.id}
                      className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-xs">{lr.studentName}</span>
                          <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">
                            {lr.className} {lr.sectionName ? `· Sec ${lr.sectionName}` : ''}
                          </span>
                        </div>
                        <p className="text-xs text-on-surface-variant mt-1">
                          {lr.fromDate} to {lr.toDate} · &ldquo;{lr.reason}&rdquo;
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleLeaveAction(lr.id, 'approved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLeaveAction(lr.id, 'rejected')}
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
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                  Pending Admissions ({data.pendingAdmissions.length})
                </h3>
                {actor?.actorType === 'admin' && (
                  <Link
                    href="/custom/admin"
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    Open Admissions Desk
                  </Link>
                )}
              </div>
              <div className="space-y-2.5">
                {data.pendingAdmissions.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    No pending admission applications right now.
                  </p>
                ) : (
                  data.pendingAdmissions.map((adm) => (
                    <div
                      key={adm.id}
                      className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-xs text-on-surface">{adm.fullName}</span>
                          <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">
                            {adm.targetClass}
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-1">
                          Applied: {adm.submittedAt || '—'}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded bg-amber-100 text-amber-900 text-[10px] font-bold shrink-0 self-start sm:self-center">
                        {adm.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {data && activeTab === 'broadcast' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-primary" />
                <span>Publish Institute Notice</span>
              </h3>
              <form onSubmit={handleBroadcastSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Notice Title
                  </label>
                  <input
                    type="text"
                    required
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    placeholder="e.g. Faculty Meeting / Holiday Circular"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Badge
                    </label>
                    <select
                      value={broadcastBadge}
                      onChange={(e) =>
                        setBroadcastBadge(e.target.value as 'New' | 'Exam' | 'Results' | 'Notice')
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    >
                      <option value="Notice">Notice</option>
                      <option value="New">New</option>
                      <option value="Exam">Exam</option>
                      <option value="Results">Results</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Category
                    </label>
                    <select
                      value={broadcastCategory}
                      onChange={(e) =>
                        setBroadcastCategory(
                          e.target.value as 'all' | 'academic' | 'admissions' | 'examinations'
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                    >
                      <option value="all">General</option>
                      <option value="academic">Academic</option>
                      <option value="examinations">Examinations</option>
                      <option value="admissions">Admissions</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Notice Content
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={broadcastContent}
                    onChange={(e) => setBroadcastContent(e.target.value)}
                    placeholder="Write notice announcement..."
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={broadcasting}
                  className="w-full py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {broadcasting ? 'Publishing...' : 'Publish Notice'}
                </button>
              </form>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-outline-variant/20 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                About Dual-Mode Access
              </h3>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                This private app shares your existing Teacher or Admin login session. Teachers granted
                Head of Institute access can switch back to Teacher Mode at any time, and Super Admin
                can grant or revoke access immediately from Admin → Settings &amp; Users.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
