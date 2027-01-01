'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  Plus,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  Link2,
  Upload,
  FlaskConical,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  BiometricDevice,
  BiometricDeviceScope,
  BiometricMapping,
  BiometricPunchEvent,
  BiometricSettings,
  BiometricVendor,
  ShiftType,
} from '@/lib/types';

interface DirectoryStudent {
  id: string;
  fullName: string;
  systemId?: string;
  rollNumber?: number;
  className?: string;
  sectionName?: string;
}

interface DirectoryTeacher {
  id: string;
  name: string;
  employeeId?: string;
  designation?: string;
  staffCategory?: 'Teacher' | 'Staff';
  email?: string;
}

const DEFAULT_SETTINGS: BiometricSettings = {
  enabled: false,
  gracePeriodMinutes: 15,
  absentCutoffTime: '11:00',
  morningStartTime: '08:00',
  dayStartTime: '12:00',
  staffStartTime: '08:30',
  minCheckoutGapMinutes: 5,
  respectManualOverrides: true,
  respectApprovedLeaves: true,
  autoSyncToAttendanceSheet: true,
};

interface BulkPreviewRow {
  deviceUserId: string;
  identifier: string;
  deviceId: string;
  matched?: {
    targetType: 'student' | 'teacher';
    targetId: string;
    label: string;
  };
}

function getTodayDateBD(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export default function BiometricSettingsCard() {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<BiometricSettings>(DEFAULT_SETTINGS);
  const [devices, setDevices] = useState<BiometricDevice[]>([]);
  const [mappings, setMappings] = useState<BiometricMapping[]>([]);
  const [unmappedPunches, setUnmappedPunches] = useState<BiometricPunchEvent[]>([]);
  const [recentPunches, setRecentPunches] = useState<BiometricPunchEvent[]>([]);
  const [students, setStudents] = useState<DirectoryStudent[]>([]);
  const [teachers, setTeachers] = useState<DirectoryTeacher[]>([]);

  // Device form
  const [devName, setDevName] = useState('');
  const [devSerial, setDevSerial] = useState('');
  const [devLocation, setDevLocation] = useState('');
  const [devVendor, setDevVendor] = useState<BiometricVendor>('zkteco');
  const [devScope, setDevScope] = useState<BiometricDeviceScope>('mixed');
  const [devShift, setDevShift] = useState<ShiftType>('Morning');
  const [devStartTime, setDevStartTime] = useState('08:00');
  const [oneTimeTokenInfo, setOneTimeTokenInfo] = useState<{ serial: string; token: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Mapping form
  const [mapDeviceId, setMapDeviceId] = useState('ALL');
  const [mapUserId, setMapUserId] = useState('');
  const [mapTargetType, setMapTargetType] = useState<'student' | 'teacher'>('student');
  const [mapTargetId, setMapTargetId] = useState('');

  // Bulk CSV Mapping state
  const [bulkMapCsv, setBulkMapCsv] = useState('');
  const [bulkPreview, setBulkPreview] = useState<BulkPreviewRow[]>([]);

  // Simulator & CSV import
  const [simDeviceId, setSimDeviceId] = useState('');
  const [simUserId, setSimUserId] = useState('');
  const [simTimestamp, setSimTimestamp] = useState('');
  const [csvText, setCsvText] = useState('');

  const showNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/biometric/admin', { cache: 'no-store', credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load biometric configuration.');
      setSettings(data.settings || DEFAULT_SETTINGS);
      setDevices(data.devices || []);
      setMappings(data.mappings || []);
      setUnmappedPunches(data.unmappedPunches || []);
      setRecentPunches(data.recentPunches || []);
      setStudents(data.directory?.students || []);
      setTeachers(data.directory?.teachers || []);
      if (data.devices?.length && !simDeviceId) {
        setSimDeviceId(data.devices[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load biometric settings.');
    } finally {
      setLoading(false);
    }
  }, [simDeviceId]);

  useEffect(() => {
    if (expanded) {
      void loadData();
    }
  }, [expanded, loadData]);

  const callAdminAction = async (payload: Record<string, unknown>) => {
    setError(null);
    const res = await fetch('/api/biometric/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Action failed.');
    return data;
  };

  const handleSaveSettings = async (next: BiometricSettings) => {
    try {
      await callAdminAction({ action: 'updateSettings', settings: next });
      setSettings(next);
      showNotice(next.enabled ? 'Optional biometric module enabled.' : 'Biometric module turned off.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = await callAdminAction({
        action: 'createDevice',
        name: devName,
        serialNumber: devSerial,
        location: devLocation,
        vendor: devVendor,
        scope: devScope,
        shift: devShift,
        shiftStartTime: devStartTime,
      });
      setOneTimeTokenInfo({ serial: data.device.serialNumber, token: data.oneTimeToken });
      setDevName('');
      setDevSerial('');
      setDevLocation('');
      showNotice(`Device "${data.device.name}" registered. Copy the one-time token below.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add device.');
    }
  };

  const handleRotateToken = async (device: BiometricDevice) => {
    try {
      const data = await callAdminAction({ action: 'rotateDeviceToken', id: device.id });
      setOneTimeTokenInfo({ serial: device.serialNumber, token: data.oneTimeToken });
      showNotice(`Rotated token for ${device.name}. Copy it now before leaving.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rotate token.');
    }
  };

  const handleDeleteDevice = async (id: string) => {
    try {
      await callAdminAction({ action: 'deleteDevice', id });
      showNotice('Device removed.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove device.');
    }
  };

  const handleAddMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = await callAdminAction({
        action: 'upsertMapping',
        deviceId: mapDeviceId,
        deviceUserId: mapUserId,
        targetType: mapTargetType,
        targetId: mapTargetId,
      });
      setMapUserId('');
      showNotice(
        data.resolved > 0
          ? `Linked ID and retroactively applied ${data.resolved} punch(es) (sheets: ${data.syncedSheets || 0}, staff: ${data.syncedStaffRecords || 0}).`
          : 'Enrollment ID linked successfully.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link ID.');
    }
  };

  const handlePreviewBulkMappings = () => {
    const lines = bulkMapCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const preview: BulkPreviewRow[] = [];

    for (let i = 0; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 2) continue;
      if (
        i === 0 &&
        /user|device|pin|id/i.test(cols[0]) &&
        /name|code|emp|roll|system|email|identif|target|match/i.test(cols[1])
      ) {
        continue;
      }
      const deviceUserId = cols[0];
      const identifier = cols[1];
      const rawScope = (cols[2] || 'ALL').toUpperCase();
      const scopeMatch = devices.find((d) => d.serialNumber.toUpperCase() === rawScope);
      const deviceId = rawScope === 'ALL' ? 'ALL' : scopeMatch?.id || rawScope;
      const needle = identifier.toLowerCase();

      const stuMatch = students.find(
        (s) =>
          (s.systemId && s.systemId.toLowerCase() === needle) ||
          s.fullName.toLowerCase() === needle ||
          String(s.rollNumber ?? '') === identifier
      );
      const tMatch = !stuMatch
        ? teachers.find(
            (t) =>
              (t.employeeId && t.employeeId.toLowerCase() === needle) ||
              (t.email && t.email.toLowerCase() === needle) ||
              t.name.toLowerCase() === needle
          )
        : undefined;

      preview.push({
        deviceUserId,
        identifier,
        deviceId,
        matched: stuMatch
          ? { targetType: 'student', targetId: stuMatch.id, label: `Student: ${stuMatch.fullName}` }
          : tMatch
            ? {
                targetType: 'teacher',
                targetId: tMatch.id,
                label: `${tMatch.staffCategory || 'Teacher'}: ${tMatch.name}`,
              }
            : undefined,
      });
    }
    setBulkPreview(preview);
    if (preview.length === 0) {
      setError('No valid rows detected. Format: deviceUserId,systemIdOrEmployeeIdOrName[,deviceSerialOrALL]');
    } else {
      setError(null);
    }
  };

  const handleCommitBulkMappings = async () => {
    const matchedEntries = bulkPreview
      .filter((r) => Boolean(r.matched))
      .map((r) => ({
        deviceId: r.deviceId,
        deviceUserId: r.deviceUserId,
        targetType: r.matched!.targetType,
        targetId: r.matched!.targetId,
      }));
    if (matchedEntries.length === 0) {
      setError('No matched rows to import.');
      return;
    }
    try {
      const data = await callAdminAction({ action: 'bulkUpsertMappings', entries: matchedEntries });
      setBulkMapCsv('');
      setBulkPreview([]);
      showNotice(
        `Bulk linked ${data.linked} ID(s) (retro punches: ${data.resolved}, student sheets: ${data.syncedSheets}, staff rows: ${data.syncedStaffRecords}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk mapping failed.');
    }
  };

  const handleSimulatePunch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = await callAdminAction({
        action: 'simulatePunch',
        deviceId: simDeviceId,
        deviceUserId: simUserId,
        timestamp: simTimestamp,
      });
      showNotice(
        `Simulated (${data.date} ${data.time}): applied=${data.applied}, unmapped=${data.unmapped}, dup=${data.duplicate}, sheets=${data.syncedSheets}, staff=${data.syncedStaffRecords || 0}`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed.');
    }
  };

  const handleImportCsv = async () => {
    try {
      const data = await callAdminAction({
        action: 'importCsv',
        deviceId: simDeviceId,
        csvText,
      });
      setCsvText('');
      showNotice(
        `CSV imported: total=${data.total}, applied=${data.applied}, unmapped=${data.unmapped}, dup=${data.duplicate}, sheets=${data.syncedSheets}, staff=${data.syncedStaffRecords || 0}`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const webhookPath = '/api/biometric/push';

  return (
    <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
      <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-on-surface">
                Optional Biometric Attendance (ZKTeco / Hikvision)
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  settings.enabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-surface-container-high text-on-surface-variant'
                }`}
              >
                {settings.enabled ? 'Enabled' : 'Optional · Off by Default'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Connect ZKTeco ADMS, Hikvision ISAPI, or CSV exports by linking device User IDs — no raw face or fingerprint data is ever stored here.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="px-4 py-2 rounded-xl border border-outline-variant/35 bg-surface-container-low hover:bg-surface-container text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          {expanded ? 'Hide Module' : 'Configure / Test'}
        </button>
      </div>

      {expanded && (
        <div className="px-6 pb-6 pt-2 border-t border-outline-variant/20 space-y-5 text-xs">
          {notice && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
              {notice}
            </div>
          )}
          {error && (
            <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
              {error}
            </div>
          )}

          {/* Master toggle + safeguards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20">
            <label className="flex items-center gap-2 font-bold text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => void handleSaveSettings({ ...settings, enabled: e.target.checked })}
              />
              Enable Biometric Module
            </label>
            <label className="flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.respectApprovedLeaves}
                onChange={(e) =>
                  void handleSaveSettings({ ...settings, respectApprovedLeaves: e.target.checked })
                }
              />
              Keep Approved Leaves (LV)
            </label>
            <label className="flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.respectManualOverrides}
                onChange={(e) =>
                  void handleSaveSettings({ ...settings, respectManualOverrides: e.target.checked })
                }
              />
              Respect Teacher Overrides
            </label>
            <div className="flex items-center gap-2">
              <span className="text-on-surface-variant font-medium">Grace (min):</span>
              <input
                type="number"
                min={0}
                max={120}
                value={settings.gracePeriodMinutes}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    gracePeriodMinutes: Math.max(0, parseInt(e.target.value, 10) || 0),
                  }))
                }
                onBlur={() => void handleSaveSettings(settings)}
                className="w-16 px-2 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono font-bold"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-on-surface-variant font-medium">Morning:</span>
              <input
                type="time"
                value={settings.morningStartTime || '08:00'}
                onChange={(e) => setSettings((prev) => ({ ...prev, morningStartTime: e.target.value }))}
                onBlur={() => void handleSaveSettings(settings)}
                className="px-2 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono font-bold"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-on-surface-variant font-medium">Day:</span>
              <input
                type="time"
                value={settings.dayStartTime || '12:00'}
                onChange={(e) => setSettings((prev) => ({ ...prev, dayStartTime: e.target.value }))}
                onBlur={() => void handleSaveSettings(settings)}
                className="px-2 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono font-bold"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-on-surface-variant font-medium">Staff/Teacher:</span>
              <input
                type="time"
                value={settings.staffStartTime || '08:30'}
                onChange={(e) => setSettings((prev) => ({ ...prev, staffStartTime: e.target.value }))}
                onBlur={() => void handleSaveSettings(settings)}
                className="px-2 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono font-bold"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-on-surface-variant font-medium">Min Out Gap (m):</span>
              <input
                type="number"
                min={1}
                max={180}
                value={settings.minCheckoutGapMinutes ?? 5}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    minCheckoutGapMinutes: Math.max(1, parseInt(e.target.value, 10) || 5),
                  }))
                }
                onBlur={() => void handleSaveSettings(settings)}
                className="w-16 px-2 py-1 rounded-lg bg-white border border-outline-variant/30 font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-variant px-1">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Push Webhook URL: <code className="font-mono font-bold text-on-surface">{webhookPath}</code> (Header: <code className="font-mono">X-Device-Token</code>)
            </span>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1 font-semibold text-primary-container hover:underline cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* One-time token banner */}
          {oneTimeTokenInfo && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
              <div className="font-bold text-amber-900">
                One-time device token for <code className="font-mono">{oneTimeTokenInfo.serial}</code> (shown once — only a hash is stored):
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-1.5 rounded-lg bg-white border border-amber-200 font-mono text-[11px] break-all">
                  {oneTimeTokenInfo.token}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('token', oneTimeTokenInfo.token)}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'token' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'token' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}

          {/* Register Device */}
          <form
            onSubmit={handleAddDevice}
            className="grid grid-cols-1 md:grid-cols-7 gap-2.5 p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20"
          >
            <input
              type="text"
              placeholder="Device Name (e.g. Main Gate)"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
              required
              className="px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
            />
            <input
              type="text"
              placeholder="Serial Number (e.g. ZK-001)"
              value={devSerial}
              onChange={(e) => setDevSerial(e.target.value)}
              required
              className="px-3 py-2 rounded-lg bg-white border border-outline-variant/30 font-mono"
            />
            <input
              type="text"
              placeholder="Location (e.g. Staff Room)"
              value={devLocation}
              onChange={(e) => setDevLocation(e.target.value)}
              className="px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
            />
            <select
              value={devVendor}
              onChange={(e) => setDevVendor(e.target.value as BiometricVendor)}
              className="px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
            >
              <option value="zkteco">ZKTeco (ADMS)</option>
              <option value="hikvision">Hikvision (ISAPI)</option>
              <option value="generic">Generic / Relay JSON</option>
            </select>
            <select
              value={devScope}
              onChange={(e) => setDevScope(e.target.value as BiometricDeviceScope)}
              className="px-3 py-2 rounded-lg bg-white border border-outline-variant/30"
            >
              <option value="mixed">Scope: Both</option>
              <option value="staff">Scope: Staff Only</option>
              <option value="students">Scope: Students Only</option>
            </select>
            <div className="flex gap-1.5">
              <select
                value={devShift}
                onChange={(e) => setDevShift(e.target.value as ShiftType)}
                className="w-1/2 px-2 py-2 rounded-lg bg-white border border-outline-variant/30"
              >
                <option value="Morning">Morning</option>
                <option value="Day">Day</option>
              </select>
              <input
                type="time"
                value={devStartTime}
                onChange={(e) => setDevStartTime(e.target.value)}
                className="w-1/2 px-2 py-2 rounded-lg bg-white border border-outline-variant/30 font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Device
            </button>
          </form>

          {/* Devices list */}
          {devices.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-outline-variant/20">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low text-on-surface-variant">
                  <tr>
                    <th className="py-2 px-3">Device</th>
                    <th className="py-2 px-3">Serial / Vendor</th>
                    <th className="py-2 px-3">Scope &amp; Shift</th>
                    <th className="py-2 px-3">Token Prefix</th>
                    <th className="py-2 px-3">Last Seen</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15">
                  {devices.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 px-3 font-bold">{d.name}</td>
                      <td className="py-2 px-3 font-mono">{d.serialNumber} · {d.vendor}</td>
                      <td className="py-2 px-3 capitalize">{d.scope} · {d.shift} ({d.shiftStartTime})</td>
                      <td className="py-2 px-3 font-mono">{d.tokenPrefix}…</td>
                      <td className="py-2 px-3 text-on-surface-variant">
                        {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : 'Never'}
                      </td>
                      <td className="py-2 px-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => void handleRotateToken(d)}
                          className="text-indigo-700 hover:underline font-semibold cursor-pointer"
                        >
                          Rotate Token
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDevice(d.id)}
                          className="text-red-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Enrollment ID Mapping */}
          <div className="space-y-2.5 p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20">
            <h3 className="font-bold text-on-surface flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-primary-container" />
              Link Device User ID to Student or Teacher ({mappings.length} linked)
            </h3>
            <form onSubmit={handleAddMapping} className="grid grid-cols-1 md:grid-cols-5 gap-2">
              <select
                value={mapDeviceId}
                onChange={(e) => setMapDeviceId(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30"
              >
                <option value="ALL">All Devices</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.serialNumber})</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Device User ID (e.g. 1042)"
                value={mapUserId}
                onChange={(e) => setMapUserId(e.target.value)}
                required
                className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-mono"
              />
              <select
                value={mapTargetType}
                onChange={(e) => {
                  setMapTargetType(e.target.value as 'student' | 'teacher');
                  setMapTargetId('');
                }}
                className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30"
              >
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
              </select>
              <select
                value={mapTargetId}
                onChange={(e) => setMapTargetId(e.target.value)}
                required
                className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30"
              >
                <option value="">Select {mapTargetType}…</option>
                {mapTargetType === 'student'
                  ? students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.className} · Roll {s.rollNumber})
                      </option>
                    ))
                  : teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        [{t.staffCategory || 'Teacher'}] {t.name} ({t.employeeId || t.designation || 'Staff'})
                      </option>
                    ))}
              </select>
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
              >
                Link ID
              </button>
            </form>
            {unmappedPunches.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1.5">
                <div className="text-[11px] text-amber-900 font-bold">
                  {unmappedPunches.length} unmapped punch(es) waiting — click an ID to pre-fill the linker above:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Map(unmappedPunches.map((p) => [`${p.deviceId}:${p.deviceUserId}`, p])).values()
                  )
                    .slice(0, 12)
                    .map((p) => (
                      <button
                        key={`${p.deviceId}:${p.deviceUserId}`}
                        type="button"
                        onClick={() => {
                          setMapDeviceId(p.deviceId);
                          setMapUserId(p.deviceUserId);
                        }}
                        className="px-2 py-1 rounded-md bg-white border border-amber-300 text-amber-900 font-mono text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                      >
                        ID {p.deviceUserId} · {p.deviceSerial}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Bulk CSV Mapping */}
            <div className="pt-2 border-t border-outline-variant/20 space-y-2">
              <div className="font-bold text-on-surface text-[11px]">
                Bulk CSV ID Mapping (export device user list once — matches systemId, employeeId, roll, email, or name)
              </div>
              <textarea
                rows={2}
                placeholder={'deviceUserId,identifier,deviceSerialOrALL\n101,EMP-001,ALL\n1001,BHS-2026-0001,ZK-001'}
                value={bulkMapCsv}
                onChange={(e) => {
                  setBulkMapCsv(e.target.value);
                  setBulkPreview([]);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-[11px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePreviewBulkMappings}
                  disabled={!bulkMapCsv.trim()}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  Preview Matches
                </button>
                {bulkPreview.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleCommitBulkMappings()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                  >
                    Link {bulkPreview.filter((r) => r.matched).length} Matched Row(s)
                  </button>
                )}
              </div>
              {bulkPreview.length > 0 && (
                <div className="text-[11px] bg-white rounded-lg border border-outline-variant/25 p-2 space-y-1 max-h-32 overflow-y-auto">
                  {bulkPreview.map((r, idx) => (
                    <div key={`${r.deviceUserId}-${idx}`} className="flex justify-between gap-2">
                      <span className="font-mono">{r.deviceUserId} → {r.identifier}</span>
                      <span className={r.matched ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                        {r.matched ? r.matched.label : 'No match'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Simulator & CSV Fallback */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleSimulatePunch}
              className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 space-y-2.5"
            >
              <h3 className="font-bold text-on-surface flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4 text-purple-700" />
                Test Punch Simulator (No Hardware Required)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={simDeviceId}
                  onChange={(e) => setSimDeviceId(e.target.value)}
                  required
                  className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30"
                >
                  <option value="">Select Device…</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="User ID (e.g. 1042)"
                  value={simUserId}
                  onChange={(e) => setSimUserId(e.target.value)}
                  required
                  className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
                <input
                  type="text"
                  placeholder="YYYY-MM-DD HH:mm:ss"
                  value={simTimestamp}
                  onChange={(e) => setSimTimestamp(e.target.value)}
                  className="px-2.5 py-2 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Preset: 08:05 In', time: `${getTodayDateBD()} 08:05:00` },
                  { label: 'Preset: 08:52 Late', time: `${getTodayDateBD()} 08:52:00` },
                  { label: 'Preset: 16:10 Out', time: `${getTodayDateBD()} 16:10:00` },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSimTimestamp(preset.time)}
                    className="px-2 py-1 rounded-md bg-white border border-purple-200 text-purple-800 font-semibold text-[10px] hover:bg-purple-50 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-bold cursor-pointer"
              >
                Send Test Punch
              </button>
            </form>

            <div className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 space-y-2.5">
              <h3 className="font-bold text-on-surface flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-sky-700" />
                USB / CSV Log Fallback Import
              </h3>
              <textarea
                rows={2}
                placeholder={'deviceUserId,YYYY-MM-DD HH:mm:ss\n1042,2026-01-15 08:12:00'}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => void handleImportCsv()}
                disabled={!simDeviceId || !csvText.trim()}
                className="px-4 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                Import CSV Punches
              </button>
            </div>
          </div>

          {recentPunches.length > 0 && (
            <div className="text-[11px] text-on-surface-variant">
              Recent punches logged: <strong>{recentPunches.length}</strong> — latest:{' '}
              {recentPunches
                .slice(0, 3)
                .map((p) => `${p.deviceUserId} (${p.status} · ${p.time})`)
                .join(' | ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
