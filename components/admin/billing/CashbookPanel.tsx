'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { CMSConfig, PaymentTransaction } from '@/lib/types';

interface CashbookSummary {
  grossCollected: number;
  totalReversals: number;
  netCollected: number;
  totalWaivers: number;
  cashInHand: number;
  bankTotal: number;
  mfsTotal: number;
  byMethod: Record<string, number>;
  transactionCount: number;
}

interface KhatRow {
  label: string;
  collected: number;
  waived: number;
  reversed: number;
  netCollected: number;
}

interface CashbookTx extends PaymentTransaction {
  isReversed?: boolean;
}

function getTodayBD(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function CashbookPanel({ cmsConfig }: { cmsConfig: CMSConfig }) {
  const today = getTodayBD();
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [method, setMethod] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CashbookSummary | null>(null);
  const [byKhat, setByKhat] = useState<KhatRow[]>([]);
  const [transactions, setTransactions] = useState<CashbookTx[]>([]);

  const loadCashbook = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ fromDate, toDate, method });
      const res = await fetch(`/api/billing/cashbook?${qs.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not load cashbook.');
      }
      setSummary(data.summary);
      setByKhat(Array.isArray(data.byKhat) ? data.byKhat : []);
      setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cashbook.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, method]);

  useEffect(() => {
    void loadCashbook();
  }, [loadCashbook]);

  const csvUrl = `/api/billing/cashbook?${new URLSearchParams({
    fromDate,
    toDate,
    method,
    format: 'csv',
  }).toString()}`;

  return (
    <div className="space-y-6">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 10mm;
          }
        }
      `}</style>

      {/* Print Header */}
      <div className="hidden print:block text-center border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-lg font-bold text-slate-950">{cmsConfig.schoolName}</h2>
        <p className="text-xs text-slate-600">
          {cmsConfig.address} · EIIN: {cmsConfig.eiin}
        </p>
        <p className="text-sm font-semibold text-slate-900 mt-1">
          Daily Cashbook &amp; Bank Book ({fromDate} to {toDate})
        </p>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-outline-variant/25 pb-4 no-print">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-on-surface-variant mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-mono tabular-nums text-on-surface"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-on-surface-variant mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-mono tabular-nums text-on-surface"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-on-surface-variant mb-1">Channel</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface"
            >
              <option value="ALL">All Channels</option>
              <option value="Cash">Cash in Hand</option>
              <option value="Bank">Bank Deposit</option>
              <option value="bKash">bKash</option>
              <option value="Nagad">Nagad</option>
              <option value="Rocket">Rocket</option>
              <option value="Waiver">Waivers</option>
              <option value="Reversal">Reversals</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFromDate(today);
                setToDate(today);
              }}
              className="px-3 py-2 rounded-lg border border-outline-variant/30 text-xs font-medium text-on-surface hover:bg-surface-container-low cursor-pointer whitespace-nowrap shrink-0"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setFromDate(`${today.slice(0, 7)}-01`);
                setToDate(today);
              }}
              className="px-3 py-2 rounded-lg border border-outline-variant/30 text-xs font-medium text-on-surface hover:bg-surface-container-low cursor-pointer whitespace-nowrap shrink-0"
            >
              This Month
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCashbook()}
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
            Print Cashbook
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Channel Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">Net Collection</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
            ৳{(summary?.netCollected ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
            {summary?.transactionCount ?? 0} entries · ৳{(summary?.totalReversals ?? 0).toLocaleString()} reversed
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">Cash in Hand</div>
          <div className="text-xl font-bold font-mono tabular-nums text-on-surface mt-1">
            ৳{(summary?.cashInHand ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Counter receipts</div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">Bank Book</div>
          <div className="text-xl font-bold font-mono tabular-nums text-on-surface mt-1">
            ৳{(summary?.bankTotal ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Deposits &amp; SSLCommerz</div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">MFS Wallets</div>
          <div className="text-xl font-bold font-mono tabular-nums text-on-surface mt-1">
            ৳{(summary?.mfsTotal ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
            bKash ৳{(summary?.byMethod?.bKash ?? 0).toLocaleString()} · Nagad ৳{(summary?.byMethod?.Nagad ?? 0).toLocaleString()}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
          <div className="text-[11px] font-medium text-on-surface-variant">Waivers Granted</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-800 mt-1">
            ৳{(summary?.totalWaivers ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Concessions &amp; discounts</div>
        </div>
      </div>

      {/* Khat-wise Breakdown */}
      <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant/20 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-on-surface">Khat-wise Collection Summary</h3>
          <span className="text-xs text-on-surface-variant">{byKhat.length} active fee head(s)</span>
        </div>
        {byKhat.length === 0 ? (
          <div className="p-6 text-center text-xs text-on-surface-variant">
            No Khat allocations recorded for the selected date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-medium border-b border-outline-variant/20">
                  <th className="py-2.5 px-4">Fee Head (Khat)</th>
                  <th className="py-2.5 px-4 text-right">Collected</th>
                  <th className="py-2.5 px-4 text-right">Reversed</th>
                  <th className="py-2.5 px-4 text-right">Waived</th>
                  <th className="py-2.5 px-4 text-right">Net Realized</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15 text-on-surface">
                {byKhat.map((k) => (
                  <tr key={k.label} className="hover:bg-surface-container-low/40">
                    <td className="py-2.5 px-4 font-medium">{k.label}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      ৳{k.collected.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">
                      {k.reversed > 0 ? `-৳${k.reversed.toLocaleString()}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800">
                      {k.waived > 0 ? `৳${k.waived.toLocaleString()}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-800">
                      ৳{k.netCollected.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Immutable Chronological Cashbook Ledger */}
      <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant/20 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-on-surface">Transaction Ledger (Append-Only)</h3>
          <span className="text-xs text-on-surface-variant tabular-nums">
            {fromDate} to {toDate} · {transactions.length} row(s)
          </span>
        </div>
        {loading && transactions.length === 0 ? (
          <div className="p-6 text-center text-xs text-on-surface-variant">Loading cashbook transactions...</div>
        ) : transactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">
            No transactions recorded between {fromDate} and {toDate}. Collect a payment from the Account Ledger to populate this Cashbook.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-medium border-b border-outline-variant/20">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Receipt No</th>
                  <th className="py-2.5 px-4">Student &amp; Class</th>
                  <th className="py-2.5 px-4">Type · Channel</th>
                  <th className="py-2.5 px-4">Khat Breakdown</th>
                  <th className="py-2.5 px-4">By</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15 text-on-surface">
                {transactions.map((tx) => {
                  const isReversal = tx.kind === 'reversal';
                  const isWaiver = tx.kind === 'waiver';
                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-surface-container-low/40 ${tx.isReversed ? 'opacity-60 line-through' : ''}`}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">{tx.recordedDate}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-medium whitespace-nowrap">
                        {tx.receiptNo}
                        <span className="block text-[10px] text-on-surface-variant font-normal">{tx.invoiceNo}</span>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-medium block">{tx.studentName}</span>
                        <span className="text-[11px] text-on-surface-variant">
                          {tx.className} · Roll #{tx.rollNumber}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={
                            isReversal
                              ? 'text-red-700 font-semibold'
                              : isWaiver
                              ? 'text-amber-800 font-semibold'
                              : 'text-emerald-800 font-semibold'
                          }
                        >
                          {tx.kind === 'payment' ? 'Payment' : tx.kind === 'waiver' ? 'Waiver' : 'Reversal'}
                        </span>
                        <span className="text-on-surface-variant"> · {tx.method}</span>
                        {tx.transactionId && (
                          <span className="block text-[10px] font-mono text-on-surface-variant">
                            {tx.transactionId}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-on-surface-variant">
                        {(tx.khatAllocations || []).map((a) => `${a.label} (৳${a.amount})`).join(' · ') || tx.month}
                        {tx.reason && (
                          <span className="block text-[10px] text-on-surface-variant/80 mt-0.5">
                            Note: {tx.reason}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-on-surface-variant whitespace-nowrap">
                        {tx.recordedBy}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          isReversal
                            ? 'text-red-700'
                            : isWaiver
                            ? 'text-amber-800'
                            : 'text-emerald-800'
                        }`}
                      >
                        {isReversal ? '-' : ''}৳{Number(tx.amount || 0).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Print-only Signatures */}
      <div className="hidden print:grid grid-cols-3 gap-8 pt-12 text-center text-xs text-slate-700">
        <div>
          <div className="border-t border-slate-500 pt-1.5 font-semibold">Prepared By (Accounts Officer)</div>
        </div>
        <div>
          <div className="border-t border-slate-500 pt-1.5 font-semibold">Verified By (Internal Audit)</div>
        </div>
        <div>
          <div className="border-t border-slate-500 pt-1.5 font-semibold">Head of Institution</div>
        </div>
      </div>
    </div>
  );
}
