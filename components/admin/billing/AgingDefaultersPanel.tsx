'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Printer, RefreshCw, Search } from 'lucide-react';
import { AcademicClass, CMSConfig } from '@/lib/types';
import { deduplicateClassesByName } from '@/lib/academic-helpers';

interface DefaulterInvoiceDetail {
  invoiceId: string;
  invoiceNo: string;
  month: string;
  dueDate: string;
  daysOverdue: number;
  bucket: '0-30' | '31-60' | '61-90' | '90+';
  netPayable: number;
  paidAmount: number;
  dueAmount: number;
  status: string;
}

interface DefaulterStudentRow {
  studentId: string;
  studentName: string;
  rollNumber: number;
  className: string;
  sectionName: string;
  invoiceCount: number;
  oldestDueDate: string;
  maxDaysOverdue: number;
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  totalDue: number;
  invoices: DefaulterInvoiceDetail[];
}

interface AgingTotals {
  totalDue: number;
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  studentCount: number;
  invoiceCount: number;
}

export default function AgingDefaultersPanel({
  cmsConfig,
  academicClasses,
}: {
  cmsConfig: CMSConfig;
  academicClasses: AcademicClass[];
}) {
  const [className, setClassName] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asOfDate, setAsOfDate] = useState('');
  const [totals, setTotals] = useState<AgingTotals>({
    totalDue: 0,
    bucket0to30: 0,
    bucket31to60: 0,
    bucket61to90: 0,
    bucket90Plus: 0,
    studentCount: 0,
    invoiceCount: 0,
  });
  const [students, setStudents] = useState<DefaulterStudentRow[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadAging = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ className });
      const res = await fetch(`/api/billing/aging?${qs.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not load aging defaulters.');
      }
      setAsOfDate(data.asOfDate || '');
      setTotals(data.totals || {});
      setStudents(Array.isArray(data.students) ? data.students : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load aging report.');
    } finally {
      setLoading(false);
    }
  }, [className]);

  useEffect(() => {
    void loadAging();
  }, [loadAging]);

  const q = searchTerm.trim().toLowerCase();
  const visibleStudents = students.filter(
    (s) =>
      !q ||
      s.studentName.toLowerCase().includes(q) ||
      s.className.toLowerCase().includes(q) ||
      String(s.rollNumber) === q
  );

  const csvUrl = `/api/billing/aging?${new URLSearchParams({
    className,
    format: 'csv',
  }).toString()}`;

  return (
    <div className="space-y-6">
      <div className="hidden print:block text-center border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-lg font-bold text-slate-950">{cmsConfig.schoolName}</h2>
        <p className="text-xs text-slate-600">
          {cmsConfig.address} · EIIN: {cmsConfig.eiin}
        </p>
        <p className="text-sm font-semibold text-slate-900 mt-1">
          Receivables Aging &amp; Defaulters Report ({className === 'ALL' ? 'All Classes' : className}) — As of {asOfDate}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/25 pb-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-on-surface-variant" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student or roll..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface"
            />
          </div>
          <select
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface"
          >
            <option value="ALL">All Classes</option>
            {deduplicateClassesByName(academicClasses).map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAging()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-outline-variant/30 text-xs font-medium text-on-surface hover:bg-surface-container-low cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <a
            href={csvUrl}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-outline-variant/30 text-xs font-medium text-on-surface hover:bg-surface-container-low whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary-container text-on-primary text-xs font-semibold hover:bg-primary cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print List
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
          {error}
        </div>
      )}

      {/* 4-Bucket Aging Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">Total Receivable</div>
          <div className="text-xl font-bold font-mono tabular-nums text-on-surface mt-1">
            ৳{totals.totalDue.toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
            {totals.studentCount} student(s) · {totals.invoiceCount} inv.
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">0–30 Days</div>
          <div className="text-xl font-bold font-mono tabular-nums text-on-surface mt-1">
            ৳{totals.bucket0to30.toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Current cycle</div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-amber-800">31–60 Days</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-800 mt-1">
            ৳{totals.bucket31to60.toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Follow-up reminder</div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-orange-800">61–90 Days</div>
          <div className="text-xl font-bold font-mono tabular-nums text-orange-800 mt-1">
            ৳{totals.bucket61to90.toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Escalated overdue</div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-red-700">90+ Days</div>
          <div className="text-xl font-bold font-mono tabular-nums text-red-700 mt-1">
            ৳{totals.bucket90Plus.toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Critical arrears</div>
        </div>
      </div>

      {/* Defaulters Aging Matrix */}
      <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant/20 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-on-surface">Student Aging Matrix</h3>
          <span className="text-xs text-on-surface-variant tabular-nums">
            As of {asOfDate || 'today'} · Sorted by oldest overdue
          </span>
        </div>

        {loading && visibleStudents.length === 0 ? (
          <div className="p-6 text-center text-xs text-on-surface-variant">Computing aging buckets...</div>
        ) : visibleStudents.length === 0 ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">
            No outstanding dues found for this selection.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-medium border-b border-outline-variant/20">
                  <th className="py-2.5 px-4">Student &amp; Class</th>
                  <th className="py-2.5 px-3 text-right">Oldest Due</th>
                  <th className="py-2.5 px-3 text-right">0–30d</th>
                  <th className="py-2.5 px-3 text-right">31–60d</th>
                  <th className="py-2.5 px-3 text-right">61–90d</th>
                  <th className="py-2.5 px-3 text-right">90+d</th>
                  <th className="py-2.5 px-4 text-right">Total Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15 text-on-surface">
                {visibleStudents.map((s) => {
                  const isOpen = expandedId === s.studentId;
                  return (
                    <Fragment key={s.studentId}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : s.studentId)}
                        className="hover:bg-surface-container-low/50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant shrink-0 no-print" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-on-surface-variant shrink-0 no-print" />
                            )}
                            <div>
                              <span className="font-semibold block">{s.studentName}</span>
                              <span className="text-[11px] text-on-surface-variant">
                                {s.className} ({s.sectionName}) · Roll #{s.rollNumber} · {s.invoiceCount} inv.
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {s.oldestDueDate}
                          <span className="block text-[10px] text-on-surface-variant">
                            {s.maxDaysOverdue}d overdue
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {s.bucket0to30 > 0 ? `৳${s.bucket0to30.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-800">
                          {s.bucket31to60 > 0 ? `৳${s.bucket31to60.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-orange-800">
                          {s.bucket61to90 > 0 ? `৳${s.bucket61to90.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-red-700">
                          {s.bucket90Plus > 0 ? `৳${s.bucket90Plus.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold">
                          ৳{s.totalDue.toLocaleString()}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-surface-container-low/40">
                          <td colSpan={7} className="px-6 py-3">
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr className="text-on-surface-variant border-b border-outline-variant/20">
                                  <th className="py-1 text-left">Invoice</th>
                                  <th className="py-1 text-left">Month</th>
                                  <th className="py-1 text-left">Due Date</th>
                                  <th className="py-1 text-right">Overdue</th>
                                  <th className="py-1 text-right">Net Payable</th>
                                  <th className="py-1 text-right">Paid</th>
                                  <th className="py-1 text-right">Balance Due</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-outline-variant/10">
                                {s.invoices.map((inv) => (
                                  <tr key={inv.invoiceId}>
                                    <td className="py-1.5 font-mono">{inv.invoiceNo}</td>
                                    <td className="py-1.5">{inv.month}</td>
                                    <td className="py-1.5 font-mono tabular-nums">{inv.dueDate}</td>
                                    <td className="py-1.5 text-right font-mono tabular-nums">
                                      {inv.daysOverdue}d ({inv.bucket})
                                    </td>
                                    <td className="py-1.5 text-right font-mono tabular-nums">
                                      ৳{inv.netPayable.toLocaleString()}
                                    </td>
                                    <td className="py-1.5 text-right font-mono tabular-nums text-emerald-800">
                                      ৳{inv.paidAmount.toLocaleString()}
                                    </td>
                                    <td className="py-1.5 text-right font-mono tabular-nums font-bold text-red-700">
                                      ৳{inv.dueAmount.toLocaleString()}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
