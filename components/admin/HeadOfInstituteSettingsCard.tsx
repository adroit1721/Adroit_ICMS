'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';

interface HeadTeacherItem {
  id: string;
  name: string;
  employeeId: string;
  designation: string;
  department: string;
  avatarUrl: string;
  isHeadOfInstitution: boolean;
  headRoleLabel: string;
  headAssignedAt: string;
  headAssignedBy: string;
}

interface InstallLinkStatus {
  active: boolean;
  expiresAt: string | null;
  createdAt: string | null;
  createdBy: string | null;
}

interface HeadOfInstituteSettingsCardProps {
  onTeachersChanged?: () => void;
}

const DEFAULT_ROLE_PRESETS = [
  'Head Teacher',
  'Assistant Head Teacher',
  'Principal',
  'Vice Principal',
  'Acting Head Teacher',
];

export default function HeadOfInstituteSettingsCard({
  onTeachersChanged,
}: HeadOfInstituteSettingsCardProps) {
  const [teachers, setTeachers] = useState<HeadTeacherItem[]>([]);
  const [rolePresets, setRolePresets] = useState<string[]>(DEFAULT_ROLE_PRESETS);
  const [installStatus, setInstallStatus] = useState<InstallLinkStatus>({
    active: false,
    expiresAt: null,
    createdAt: null,
    createdBy: null,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [rolePreset, setRolePreset] = useState('Head Teacher');
  const [customRoleLabel, setCustomRoleLabel] = useState('');
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/head-of-institute', {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Could not load Head of Institute assignments.');
        return;
      }
      setTeachers(Array.isArray(json.teachers) ? json.teachers : []);
      if (Array.isArray(json.rolePresets) && json.rolePresets.length > 0) {
        setRolePresets(json.rolePresets);
      }
      if (json.installLinkStatus) {
        setInstallStatus(json.installLinkStatus as InstallLinkStatus);
      }
      setError(null);
    } catch {
      setError('Network error loading Head of Institute settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const assignedTeachers = teachers.filter((t) => t.isHeadOfInstitution);
  const unassignedTeachers = teachers.filter((t) => !t.isHeadOfInstitution);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacherId) return;
    setBusy(true);
    setError(null);
    try {
      const label = rolePreset === '__custom__' ? customRoleLabel.trim() : rolePreset;
      const res = await fetch('/api/admin/head-of-institute', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          action: 'assign',
          teacherId: selectedTeacherId,
          headRoleLabel: label || 'Head of Institute',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to assign Head of Institute role.');
        return;
      }
      setSelectedTeacherId('');
      setCustomRoleLabel('');
      showToast(json.message);
      await loadData();
      onTeachersChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (teacherId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/head-of-institute', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({ action: 'revoke', teacherId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to revoke Head of Institute role.');
        return;
      }
      showToast(json.message);
      await loadData();
      onTeachersChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/head-of-institute', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({ action: 'generate_install_link' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Could not generate private install link.');
        return;
      }
      const fullUrl =
        typeof window !== 'undefined' ? `${window.location.origin}${json.installPath}` : json.installPath;
      setGeneratedUrl(fullUrl);
      setCopied(false);
      setInstallStatus({
        active: true,
        expiresAt: json.expiresAt || null,
        createdAt: json.createdAt || null,
        createdBy: json.createdBy || null,
      });
      showToast(json.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/head-of-institute', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({ action: 'revoke_install_link' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || 'Could not revoke install link.');
        return;
      }
      setGeneratedUrl(null);
      setInstallStatus({ active: false, expiresAt: null, createdAt: null, createdBy: null });
      showToast(json.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Unable to copy automatically — please select and copy the URL manually.');
    }
  };

  return (
    <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
      <div className="px-6 py-4 border-b border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary-container" />
            <span>Head of Institute Role &amp; Private App</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Super Admin only. Grant executive dual-mode access to multiple teachers (Head Teacher,
            Assistant Head Teacher, Principal, Vice Principal) using their existing Teacher login.
          </p>
        </div>

        <Link
          href="/head-of-institute"
          className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-bold text-on-surface inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Open App</span>
        </Link>
      </div>

      <div className="p-6 space-y-6">
        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            {error}
          </div>
        )}

        {/* Assign form */}
        <form onSubmit={handleAssign} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Select Existing Teacher
            </label>
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              disabled={loading || busy}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
              required
            >
              <option value="">Choose teacher...</option>
              {unassignedTeachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.employeeId ? ` (${t.employeeId})` : ''}
                  {t.designation ? ` · ${t.designation}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className={rolePreset === '__custom__' ? 'md:col-span-2' : 'md:col-span-4'}>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Executive Title
            </label>
            <select
              value={rolePreset}
              onChange={(e) => setRolePreset(e.target.value)}
              disabled={busy}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
            >
              {rolePresets.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="__custom__">Custom title...</option>
            </select>
          </div>

          {rolePreset === '__custom__' && (
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Custom Label
              </label>
              <input
                type="text"
                required
                value={customRoleLabel}
                onChange={(e) => setCustomRoleLabel(e.target.value)}
                placeholder="e.g. Rector"
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
              />
            </div>
          )}

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={busy || !selectedTeacherId}
              className="w-full px-4 py-2 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Grant Access</span>
            </button>
          </div>
        </form>

        {/* Currently Assigned List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Assigned Head of Institute Staff ({assignedTeachers.length})
            </h3>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="text-[11px] font-semibold text-primary inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {assignedTeachers.length === 0 ? (
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 text-xs text-on-surface-variant">
              No teachers are currently assigned Head of Institute access. Select a teacher above to
              enable their dual-mode button.
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/15 rounded-xl border border-outline-variant/20 overflow-hidden">
              {assignedTeachers.map((t) => (
                <div
                  key={t.id}
                  className="px-4 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-on-surface">{t.name}</span>
                      <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">
                        {t.headRoleLabel || 'Head of Institute'}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      {t.employeeId || 'No ID'}
                      {t.designation ? ` · ${t.designation}` : ''}
                      {t.headAssignedBy ? ` · Granted by ${t.headAssignedBy}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevoke(t.id)}
                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Private 24-Hour Install Link */}
        <div className="pt-4 border-t border-outline-variant/20 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-primary-container" />
                <span>Private Install Link (Not Public)</span>
              </h3>
              <p className="text-[11px] text-on-surface-variant mt-0.5">
                Generates a 24-hour invite link so assigned staff can install the Head of Institute
                app on their phone and sign in with their existing Teacher ID &amp; password.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateLink()}
                className="px-3 py-2 rounded-xl bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {installStatus.active ? 'Rotate Link' : 'Generate 24h Link'}
              </button>
              {installStatus.active && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRevokeLink()}
                  className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Revoke Link
                </button>
              )}
            </div>
          </div>

          {installStatus.active && installStatus.expiresAt && (
            <p className="text-[11px] text-emerald-800 font-semibold">
              Active link expires: {new Date(installStatus.expiresAt).toLocaleString()}
              {installStatus.createdBy ? ` · Created by ${installStatus.createdBy}` : ''}
            </p>
          )}

          {generatedUrl && (
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-col sm:flex-row sm:items-center gap-2">
              <code className="text-[11px] font-mono text-on-surface break-all flex-1">
                {generatedUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
