'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, RotateCcw, X } from 'lucide-react';
import { PaymentTransaction, StudentInvoice } from '@/lib/types';

interface LedgerTx extends PaymentTransaction {
  isReversed?: boolean;
}

export default function InvoiceLedgerModal({
  invoice,
  isSuperAdmin,
  initialMode = 'collect',
  onClose,
  onUpdated,
}: {
  invoice: StudentInvoice;
  isSuperAdmin: boolean;
  initialMode?: 'collect' | 'waive' | 'history';
  onClose: () => void;
  onUpdated: (updatedInvoice: StudentInvoice, message: string) => void;
}) {
  const [mode, setMode] = useState<'collect' | 'waive' | 'history'>(initialMode);
  const [transactions, setTransactions] = useState<LedgerTx[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dueAmount = Math.max(0, Number(invoice.totalPayable || 0) - Number(invoice.paidAmount || 0));

  // Collect form
  const [collectAmount, setCollectAmount] = useState(dueAmount);
  const [method, setMethod] = useState<'Cash' | 'bKash' | 'Nagad' | 'Rocket' | 'Bank'>('Cash');
  const [trxId, setTrxId] = useState('');
  const [note, setNote] = useState('');

  // Waiver form
  const [waiverAmount, setWaiverAmount] = useState(Math.min(dueAmount, 500));
  const [waiverReason, setWaiverReason] = useState('');

  // Reversal form
  const [reversingTx, setReversingTx] = useState<LedgerTx | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const loadHistory = useCallback(async () => {
    setLoadingTx(true);
    try {
      const res = await fetch(
        `/api/billing/transactions?invoiceId=${encodeURIComponent(invoice.id)}`,
        { credentials: 'include' }
      );
      const data = await res.json();
      if (res.ok && data.ok) {
        setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      }
    } finally {
      setLoadingTx(false);
    }
  }, [invoice.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/transactions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          action: 'collect',
          invoiceId: invoice.id,
          amount: Number(collectAmount),
          method,
          transactionId: trxId.trim() || undefined,
          reason: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to record payment.');
        return;
      }
      onUpdated(
        data.invoice,
        `Collected ৳${Number(collectAmount).toLocaleString()} (${method}) · Receipt ${data.transaction.receiptNo}`
      );
      await loadHistory();
    } finally {
      setSubmitting(false);
    }
  };

  const handleWaive = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/transactions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          action: 'waive',
          invoiceId: invoice.id,
          amount: Number(waiverAmount),
          reason: waiverReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to apply waiver.');
        return;
      }
      onUpdated(
        data.invoice,
        `Applied ৳${Number(waiverAmount).toLocaleString()} waiver on ${invoice.invoiceNo}.`
      );
      await loadHistory();
      setWaiverReason('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingTx) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/transactions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          action: 'reverse',
          targetTxId: reversingTx.id,
          reason: reverseReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to reverse transaction.');
        return;
      }
      onUpdated(
        data.invoice,
        `Reversed ${reversingTx.receiptNo} (৳${reversingTx.amount.toLocaleString()}). Reversal entry logged.`
      );
      setReversingTx(null);
      setReverseReason('');
      await loadHistory();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs no-print">
      <div className="bg-surface-container-lowest rounded-2xl max-w-xl w-full shadow-2xl border border-outline-variant/25 overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant/20 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-on-surface">
              {invoice.invoiceNo} · {invoice.studentName}
            </h3>
            <p className="text-[11px] text-on-surface-variant font-mono tabular-nums mt-0.5">
              {invoice.month} · Net ৳{invoice.totalPayable.toLocaleString()} · Paid ৳
              {invoice.paidAmount.toLocaleString()} · Due ৳{dueAmount.toLocaleString()}
              {invoice.waiverTotal ? ` · Waiver ৳${invoice.waiverTotal.toLocaleString()}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-3 flex items-center gap-1 border-b border-outline-variant/20">
          {(
            [
              { id: 'collect', label: 'Collect Payment' },
              { id: 'waive', label: 'Apply Waiver' },
              { id: 'history', label: `Ledger History (${transactions.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setError(null);
              }}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === tab.id
                  ? 'border-primary-container text-primary-container'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 font-medium">
              {error}
            </div>
          )}

          {/* Itemized Fee Breakdown Preview */}
          {Array.isArray(invoice.feeBreakdown) && invoice.feeBreakdown.length > 0 && (
            <div className="rounded-lg bg-surface-container-low/60 border border-outline-variant/20 px-3 py-2">
              <div className="text-[11px] font-medium text-on-surface-variant mb-1">Khat Breakdown</div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums text-[11px] text-on-surface">
                {invoice.feeBreakdown.map((item, idx) => (
                  <span key={`${item.label}-${idx}`}>
                    {item.label}: <strong>৳{Number(item.amount || 0).toLocaleString()}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {mode === 'collect' && (
            dueAmount <= 0 ? (
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
                This invoice is fully settled ({invoice.status}). Check Ledger History to inspect receipts or reversals.
              </div>
            ) : (
              <form onSubmit={handleCollect} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                      Amount (BDT — partial allowed)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={dueAmount}
                      required
                      value={collectAmount}
                      onChange={(e) => setCollectAmount(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                      Payment Channel
                    </label>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value as typeof method)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-medium"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank">Bank</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Rocket">Rocket</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                      TrxID / Slip Ref (optional)
                    </label>
                    <input
                      type="text"
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value)}
                      placeholder="Auto-generated if blank"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                      Remark (optional)
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. 1st installment"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-on-surface-variant cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-semibold hover:bg-primary disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Recording...' : 'Record Payment'}
                  </button>
                </div>
              </form>
            )
          )}

          {mode === 'waive' && (
            dueAmount <= 0 ? (
              <div className="p-4 rounded-lg bg-surface-container-low text-on-surface-variant">
                No remaining balance due on this invoice to waive.
              </div>
            ) : (
              <form onSubmit={handleWaive} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                    Waiver / Concession Amount (max ৳{dueAmount.toLocaleString()})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={dueAmount}
                    required
                    value={waiverAmount}
                    onChange={(e) => setWaiverAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                    Approval Reason (mandatory for audit)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={waiverReason}
                    onChange={(e) => setWaiverReason(e.target.value)}
                    placeholder="e.g. Full free-studentship approved by Principal"
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-on-surface-variant cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Applying...' : 'Apply Waiver'}
                  </button>
                </div>
              </form>
            )
          )}

          {mode === 'history' && (
            <div className="space-y-3">
              {loadingTx ? (
                <div className="py-6 text-center text-on-surface-variant">Loading immutable ledger...</div>
              ) : transactions.length === 0 ? (
                <div className="py-6 text-center text-on-surface-variant flex flex-col items-center gap-2">
                  <History className="w-5 h-5 opacity-50" />
                  <span>No ledger transactions recorded yet for this invoice.</span>
                </div>
              ) : (
                <div className="divide-y divide-outline-variant/20 border border-outline-variant/20 rounded-lg">
                  {transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className={`p-3 flex items-start justify-between gap-3 ${
                        tx.isReversed ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-on-surface">
                          <span className="font-mono tabular-nums">{tx.receiptNo}</span>
                          <span className="text-on-surface-variant font-normal">
                            {' '}
                            · {tx.kind === 'payment' ? 'Payment' : tx.kind === 'waiver' ? 'Waiver' : 'Reversal'} ({tx.method})
                          </span>
                          {tx.isReversed && (
                            <span className="ml-2 text-red-700 text-[10px] font-bold">Reversed</span>
                          )}
                        </div>
                        <div className="text-[11px] text-on-surface-variant font-mono tabular-nums">
                          {tx.recordedDate} · By {tx.recordedBy}
                          {tx.transactionId ? ` · Ref ${tx.transactionId}` : ''}
                        </div>
                        {tx.reason && (
                          <div className="text-[11px] text-on-surface-variant">{tx.reason}</div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono tabular-nums font-bold ${
                            tx.kind === 'reversal'
                              ? 'text-red-700'
                              : tx.kind === 'waiver'
                              ? 'text-amber-800'
                              : 'text-emerald-800'
                          }`}
                        >
                          {tx.kind === 'reversal' ? '-' : ''}৳{tx.amount.toLocaleString()}
                        </div>
                        {isSuperAdmin && tx.kind !== 'reversal' && !tx.isReversed && (
                          <button
                            type="button"
                            onClick={() => {
                              setReversingTx(tx);
                              setReverseReason('');
                            }}
                            className="inline-flex items-center gap-1 mt-1 text-[11px] font-medium text-red-700 hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Reverse
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {reversingTx && (
                <form
                  onSubmit={handleReverse}
                  className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-2.5"
                >
                  <div className="font-semibold text-red-900">
                    Reverse {reversingTx.receiptNo} (৳{reversingTx.amount.toLocaleString()})
                  </div>
                  <p className="text-[11px] text-red-800">
                    Original record stays permanently in the audit ledger; a compensating reversal entry will be appended.
                  </p>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder="Mandatory reversal reason (e.g. duplicate entry)"
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-red-300"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReversingTx(null)}
                      className="px-3 py-1.5 rounded text-red-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                    >
                      Confirm Reversal
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
