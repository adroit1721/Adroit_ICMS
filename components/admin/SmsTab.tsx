'use client';

import { useEffect, useState } from 'react';
import { useERPStore } from '@/lib/store';
import { deduplicateClassesByName } from '@/lib/academic-helpers';

export default function SmsTab() {
  const { isHydrated } = useERPStore();
  return <SmsTabInner key={isHydrated ? 'hydrated' : 'ssr'} />;
}

function SmsTabInner() {
  const { state, updateSmsConfig, refreshFromServer } = useERPStore();
  const { smsConfig, smsLogs, students, invoices, academicClasses, cmsConfig } = state;

  const [provider, setProvider] = useState(smsConfig.provider);
  const [senderId, setSenderId] = useState(smsConfig.senderId);
  const [endpointUrl, setEndpointUrl] = useState(smsConfig.endpointUrl);
  const [autoResultSms, setAutoResultSms] = useState(smsConfig.autoResultSms);
  const [autoFeeReceiptSms, setAutoFeeReceiptSms] = useState(smsConfig.autoFeeReceiptSms);

  const [targetGroup, setTargetGroup] = useState('ALL_GUARDIANS');
  const [message, setMessage] = useState(
    'Dear Guardian, please check the Student Portal for updated Term Examination schedules and academic circulars.'
  );
  const [logPage, setLogPage] = useState(1);
  const LOGS_PER_PAGE = 20;
  const totalLogPages = Math.max(1, Math.ceil(smsLogs.length / LOGS_PER_PAGE));
  const safeLogPage = Math.min(logPage, totalLogPages);
  const pagedSmsLogs = smsLogs.slice(
    (safeLogPage - 1) * LOGS_PER_PAGE,
    safeLogPage * LOGS_PER_PAGE
  );
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'warn' | 'error'; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testing, setTesting] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<{
    provider: string;
    liveConfigured: boolean;
    mode: 'live' | 'not-configured';
    missingEnvVars: string[];
  } | null>(null);

  const loadGatewayStatus = () => {
    fetch('/api/admin/sms-send', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d.gateway) setGatewayStatus(d.gateway);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadGatewayStatus();
  }, []);

  const unpaidCount = invoices.filter((i) => i.status !== 'Paid').length;

  const getEstimatedRecipients = () => {
    if (targetGroup === 'ALL_GUARDIANS') return { label: 'All Active Student Guardians', count: students.length };
    if (targetGroup === 'UNPAID_FEES') return { label: 'Unpaid Fee Defaulters', count: unpaidCount };
    return { label: `${targetGroup} Guardians`, count: students.filter((s) => s.className === targetGroup).length };
  };

  const applyTemplate = (tpl: 'result' | 'due' | 'notice') => {
    if (tpl === 'result') {
      setMessage(
        `${cmsConfig.schoolName}: Examination results have been published! Search online using Roll & Captcha or view A4 Marksheet in Student Portal.`
      );
    } else if (tpl === 'due') {
      setMessage(
        'Dear Guardian, monthly tuition invoice is currently due. Kindly settle via bKash/Nagad/Rocket inside your Student Portal.'
      );
    } else {
      setMessage(
        'Important Notice: Campus academic schedule update posted. Please visit the official Notice Board for full circular details.'
      );
    }
  };

  const showNotice = (kind: 'success' | 'warn' | 'error', text: string) => {
    setFeedback({ kind, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleSaveGateway = (e: React.FormEvent) => {
    e.preventDefault();
    updateSmsConfig({
      provider,
      senderId,
      endpointUrl,
      autoResultSms,
      autoFeeReceiptSms,
    });
    showNotice('success', 'SMS gateway settings and automated triggers saved.');
    setTimeout(() => loadGatewayStatus(), 600);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const est = getEstimatedRecipients();
    if (!message.trim() || est.count === 0 || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/sms-send', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          action: 'broadcast',
          targetGroup,
          message: message.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: {
          status: string;
          deliveredCount: number;
          attemptedCount: number;
          errorSummary?: string;
        };
      };
      if (!res.ok || !data.ok) {
        showNotice('error', data.error || 'Failed to dispatch SMS broadcast.');
        return;
      }
      await refreshFromServer();
      const status = data.result?.status || 'Queued';
      if (status === 'Delivered') {
        showNotice(
          'success',
          `Delivered to ${data.result?.deliveredCount}/${data.result?.attemptedCount} recipient(s) in "${est.label}".`
        );
      } else if (status === 'Not Configured') {
        showNotice(
          'warn',
          `Logged as Not Configured — ${data.result?.errorSummary || 'add SMS gateway credentials to server environment to send live SMS.'}`
        );
      } else {
        showNotice(
          'warn',
          `Broadcast finished with status "${status}" (${data.result?.deliveredCount || 0}/${data.result?.attemptedCount || 0} delivered). ${data.result?.errorSummary || ''}`
        );
      }
    } catch {
      showNotice('error', 'Network error while reaching SMS dispatch service.');
    } finally {
      setSending(false);
    }
  };

  const handleSendTestSms = async () => {
    if (!testPhone.trim() || testing) return;
    setTesting(true);
    try {
      const res = await fetch('/api/admin/sms-send', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          action: 'test',
          phone: testPhone.trim(),
          message: `${cmsConfig.schoolName}: Test SMS connection check.`,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: { status: string; errorSummary?: string };
      };
      if (!res.ok || !data.ok) {
        showNotice('error', data.error || 'Test SMS request failed.');
        return;
      }
      await refreshFromServer();
      const st = data.result?.status || 'Queued';
      if (st === 'Delivered') {
        showNotice('success', `Test SMS delivered to ${testPhone.trim()}.`);
      } else {
        showNotice('warn', `Test SMS status: ${st}. ${data.result?.errorSummary || ''}`);
      }
    } catch {
      showNotice('error', 'Network error while sending test SMS.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="flex flex-col w-full space-y-6">
      <div>
        <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-container font-semibold">
          Guardian &amp; Faculty Communication
        </span>
        <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
          SMS Management &amp; Automated Alerts
        </h1>
        <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
          Configure SMS HTTP gateway (BulkSMSBD / SSL Wireless / Twilio), automate result &amp; fee alerts, and send targeted guardian broadcasts.
        </p>
      </div>

      {gatewayStatus && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            gatewayStatus.liveConfigured
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>
            {gatewayStatus.liveConfigured
              ? `Live SMS gateway ready (${gatewayStatus.provider}). Messages will be dispatched over HTTPS.`
              : `SMS gateway not configured for live delivery (${gatewayStatus.provider}). Missing server env: ${gatewayStatus.missingEnvVars.join(', ')}.`}
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.kind === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">
            {feedback.kind === 'success' ? 'check_circle' : 'info'}
          </span>
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Compose Broadcast */}
        <form
          onSubmit={handleSendBroadcast}
          className="lg:col-span-7 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-on-surface border-b border-outline-variant/20 pb-3">
            Send SMS Broadcast
          </h2>

          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-on-surface-variant">Target Audience</label>
            <select
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="ALL_GUARDIANS">All Active Guardians ({students.length} students)</option>
              <option value="UNPAID_FEES">Unpaid Fee Defaulters ({unpaidCount} pending invoices)</option>
              {deduplicateClassesByName(academicClasses).map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} Guardians Only
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-on-surface-variant font-medium self-center mr-1">Quick Templates:</span>
            <button
              type="button"
              onClick={() => applyTemplate('result')}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container font-semibold cursor-pointer"
            >
              Result Published
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('due')}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container font-semibold cursor-pointer"
            >
              Fee Due Reminder
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('notice')}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container font-semibold cursor-pointer"
            >
              General Notice
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-on-surface-variant">
              <label className="font-semibold">SMS Message Body</label>
              <span className="font-mono tabular-nums">{message.length} chars ({Math.ceil(message.length / 160)} SMS part)</span>
            </div>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={getEstimatedRecipients().count === 0 || sending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary text-xs font-bold shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">send</span>
              {sending
                ? 'Dispatching...'
                : `Dispatch SMS to ${getEstimatedRecipients().count} Recipient(s)`}
            </button>
          </div>
        </form>

        {/* Gateway Config */}
        <form
          onSubmit={handleSaveGateway}
          className="lg:col-span-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-bold text-on-surface border-b border-outline-variant/20 pb-3">
            Gateway API &amp; Triggers
          </h2>

          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">SMS Provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as typeof provider)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="BulkSMSBD">BulkSMSBD (Bangladesh Local)</option>
              <option value="SSLWireless">SSL Wireless (Masking / Non-Masking)</option>
              <option value="Twilio">Twilio Programmable SMS</option>
              <option value="CustomHTTP">Custom REST Webhook</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Approved Sender ID / Mask</label>
            <input
              type="text"
              value={senderId}
              onChange={(e) => setSenderId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Provider API Endpoint</label>
            <input
              type="text"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoResultSms}
                onChange={(e) => setAutoResultSms(e.target.checked)}
              />
              <span className="font-semibold">Auto-send GPA summary SMS on Result Publication</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoFeeReceiptSms}
                onChange={(e) => setAutoFeeReceiptSms(e.target.checked)}
              />
              <span className="font-semibold">Auto-send Receipt confirmation on MFS fee payment</span>
            </label>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-secondary text-on-secondary font-bold cursor-pointer"
          >
            Save Gateway Configuration
          </button>

          <div className="pt-3 border-t border-outline-variant/20 space-y-2">
            <label className="block font-semibold text-on-surface-variant">
              Send Test SMS (Verify Connection)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="flex-1 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono"
              />
              <button
                type="button"
                disabled={testing || !testPhone.trim()}
                onClick={handleSendTestSms}
                className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-bold text-on-surface disabled:opacity-50 cursor-pointer shrink-0"
              >
                {testing ? 'Sending...' : 'Test'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* SMS Log Table */}
      <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant/20">
          <h3 className="text-sm font-bold text-on-surface">Recent SMS Dispatch History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-container-low text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">Timestamp</th>
                <th className="py-3 px-4 font-semibold">Target Audience</th>
                <th className="py-3 px-4 font-semibold text-center">Recipients</th>
                <th className="py-3 px-4 font-semibold">Message</th>
                <th className="py-3 px-4 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/15">
              {pagedSmsLogs.map((log) => (
                <tr key={log.id} className="hover:bg-surface-container-low/40">
                  <td className="py-3 px-4 font-mono tabular-nums text-on-surface-variant whitespace-nowrap">
                    {log.sentAt}
                  </td>
                  <td className="py-3 px-4 font-semibold text-on-surface">{log.recipientGroup}</td>
                  <td className="py-3 px-4 text-center font-mono font-bold tabular-nums">{log.recipientCount}</td>
                  <td className="py-3 px-4 text-on-surface-variant max-w-md">{log.message}</td>
                  <td className="py-3 px-4 text-right">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        log.status === 'Delivered'
                          ? 'bg-emerald-100 text-emerald-900'
                          : log.status === 'Failed'
                          ? 'bg-red-100 text-red-900'
                          : log.status === 'Not Configured'
                          ? 'bg-slate-100 text-slate-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {log.status}
                    </span>
                    {log.errorSummary && (
                      <div className="text-[10px] text-on-surface-variant mt-0.5 max-w-[200px] ml-auto truncate" title={log.errorSummary}>
                        {log.errorSummary}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {smsLogs.length > LOGS_PER_PAGE && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-outline-variant/20 bg-surface-container-low/50 text-xs text-on-surface-variant">
            <span>
              Showing {(safeLogPage - 1) * LOGS_PER_PAGE + 1}–
              {Math.min(safeLogPage * LOGS_PER_PAGE, smsLogs.length)} of {smsLogs.length} logs
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeLogPage <= 1}
                onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-outline-variant/40 bg-white text-on-surface font-semibold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-mono font-semibold text-on-surface">
                {safeLogPage} / {totalLogPages}
              </span>
              <button
                type="button"
                disabled={safeLogPage >= totalLogPages}
                onClick={() => setLogPage((p) => Math.min(totalLogPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-outline-variant/40 bg-white text-on-surface font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
