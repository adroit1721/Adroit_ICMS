'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  PlusCircle,
  Receipt,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { StudentInvoice } from '@/lib/types';
import { deduplicateClassesByName } from '@/lib/academic-helpers';
import DualCopyPaymentReceiptModal from '@/components/common/DualCopyPaymentReceiptModal';
import CashbookPanel from '@/components/admin/billing/CashbookPanel';
import AgingDefaultersPanel from '@/components/admin/billing/AgingDefaultersPanel';
import FeeStructurePanel from '@/components/admin/billing/FeeStructurePanel';
import InvoiceLedgerModal from '@/components/admin/billing/InvoiceLedgerModal';
import { fetchPaginatedInvoices, PaginatedResult } from '@/lib/api/domain-client';

function getCurrentMonthLabelBD(): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
}

export default function BillingTab() {
  const { isHydrated } = useERPStore();
  return <BillingTabInner key={isHydrated ? 'hydrated' : 'ssr'} />;
}

function BillingTabInner() {
  const {
    state,
    authSession,
    dbStatus,
    recordFeePayment,
    updateMfsConfig,
    refreshFromServer,
  } = useERPStore();
  const { invoices, students, admissions, cmsConfig, mfsConfig, academicClasses, instituteRules } = state;

  const isSuperAdmin = authSession?.role === 'Admin';
  const [subTab, setSubTab] = useState<'ledger' | 'cashbook' | 'aging' | 'structure' | 'gateway'>('ledger');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [invoicePage, setInvoicePage] = useState(1);
  const INVOICES_PER_PAGE = 25;
  const [pagedInvoiceData, setPagedInvoiceData] = useState<PaginatedResult<StudentInvoice> | null>(null);
  const [invoiceListLoading, setInvoiceListLoading] = useState(false);
  const [invoiceListRefreshKey, setInvoiceListRefreshKey] = useState(0);
  const [showCollectModal, setShowCollectModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkGenerating, setBulkGenerating] = useState(false);
  const [bulkUseStructure, setBulkUseStructure] = useState(true);
  const [bulkDueDate, setBulkDueDate] = useState('');
  const [ledgerInvoice, setLedgerInvoice] = useState<StudentInvoice | null>(null);
  const [ledgerMode, setLedgerMode] = useState<'collect' | 'waive' | 'history'>('collect');
  const [receiptInvoice, setReceiptInvoice] = useState<StudentInvoice | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [mfsCaps, setMfsCaps] = useState<{
    bkashLive: boolean;
    nagadLive: boolean;
    rocketLive: boolean;
    janataPayLive?: boolean;
    sslcommerzLive?: boolean;
    smsLive: boolean;
    webhookSecretConfigured?: boolean;
    proxyConfigured?: boolean;
    inboundIpAllowlistConfigured?: boolean;
  } | null>(null);

  useEffect(() => {
    fetch('/api/payments/mfs', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d.capabilities) setMfsCaps(d.capabilities);
      })
      .catch(() => undefined);
  }, []);

  // Collect form state
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id || '');
  const [feeMonth, setFeeMonth] = useState(() => getCurrentMonthLabelBD());
  const [amountPayable, setAmountPayable] = useState(mfsConfig.defaultMonthlyFee || 2400);
  const [paymentMethod, setPaymentMethod] = useState<'bKash' | 'Nagad' | 'Rocket' | 'Bank' | 'Cash'>('bKash');
  const [transactionId, setTransactionId] = useState('');

  // Bulk generate state
  const [bulkClass, setBulkClass] = useState('ALL');
  const [bulkMonth, setBulkMonth] = useState(() => getCurrentMonthLabelBD());
  const [bulkAmount, setBulkAmount] = useState(mfsConfig.defaultMonthlyFee || 2400);

  // MFS API config form state
  const [gatewayDraft, setGatewayDraft] = useState(mfsConfig);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const totalInvoiced = invoices.reduce((acc, i) => acc + i.totalPayable, 0);
  const totalCollected = invoices.reduce((acc, i) => acc + i.paidAmount, 0);
  const totalWaived = invoices.reduce((acc, i) => acc + (i.waiverTotal || 0), 0);
  const totalOutstanding = Math.max(0, totalInvoiced - totalCollected);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    if (subTab !== 'ledger') return;
    const ac = new AbortController();
    setInvoiceListLoading(true);
    fetchPaginatedInvoices(
      {
        page: invoicePage,
        limit: INVOICES_PER_PAGE,
        status: filterStatus !== 'all' ? filterStatus : undefined,
        q: debouncedSearch || undefined,
      },
      ac.signal
    )
      .then((res) => {
        setPagedInvoiceData(res);
      })
      .catch(() => {
        // Ignore aborts; table falls back gracefully to in-memory slice if needed
      })
      .finally(() => {
        if (!ac.signal.aborted) setInvoiceListLoading(false);
      });
    return () => ac.abort();
  }, [subTab, invoicePage, filterStatus, debouncedSearch, invoiceListRefreshKey, dbStatus.syncVersion]);

  const filteredInvoices = invoices.filter((inv) => {
    const matchesStatus = filterStatus === 'all' || inv.status === filterStatus;
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      inv.studentName.toLowerCase().includes(q) ||
      inv.invoiceNo.toLowerCase().includes(q) ||
      inv.rollNumber.toString() === searchTerm ||
      (inv.transactionId || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });
  const totalInvoiceCount = pagedInvoiceData ? pagedInvoiceData.total : filteredInvoices.length;
  const totalInvoicePages = pagedInvoiceData
    ? pagedInvoiceData.totalPages
    : Math.max(1, Math.ceil(filteredInvoices.length / INVOICES_PER_PAGE));
  const safeInvoicePage = Math.min(invoicePage, totalInvoicePages);
  const pagedInvoices = pagedInvoiceData
    ? pagedInvoiceData.items
    : filteredInvoices.slice(
        (safeInvoicePage - 1) * INVOICES_PER_PAGE,
        safeInvoicePage * INVOICES_PER_PAGE
      );

  const handleCollectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trx =
      transactionId.trim() ||
      `${paymentMethod.toUpperCase()}-${Math.floor(10000000 + Math.random() * 89999999)}`;
    const created = recordFeePayment({
      studentId: selectedStudentId,
      month: feeMonth,
      amount: amountPayable,
      method: paymentMethod,
      transactionId: trx,
    });
    setShowCollectModal(false);
    setTransactionId('');
    if (created) {
      setReceiptInvoice(created);
      setInvoiceListRefreshKey((k) => k + 1);
      showToast(`Recorded ৳${created.paidAmount} via ${paymentMethod} for ${created.studentName}.`);
    }
  };

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkGenerating(true);
    try {
      const res = await fetch('/api/billing/generate-invoices', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          className: bulkClass,
          month: bulkMonth,
          dueDate: bulkDueDate || undefined,
          useClassStructure: bulkUseStructure,
          fallbackAmount: bulkAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Could not generate bulk invoices.');
        return;
      }
      setShowBulkModal(false);
      await refreshFromServer();
      setInvoiceListRefreshKey((k) => k + 1);
      const count = Number(data.createdCount || 0);
      showToast(
        count > 0
          ? `Generated ${count} itemized invoice(s) for ${bulkMonth}.`
          : `All active students in selection already have an invoice for ${bulkMonth}.`
      );
    } finally {
      setBulkGenerating(false);
    }
  };

  const handleSaveGateway = (e: React.FormEvent) => {
    e.preventDefault();
    updateMfsConfig(gatewayDraft);
    showToast('bKash, Nagad & Rocket API merchant settings saved. Live inside Student Portal.');
  };

  return (
    <div className="flex flex-col w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-container font-semibold">
            Institutional Accounts &amp; Private Student Billing
          </span>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
            Student Fee Ledger &amp; bKash / Nagad / Rocket API
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
            Synced live with the private Student Portal checkout, bulk monthly invoicing, and MFS API merchant configuration.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-secondary text-on-secondary font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Bulk Generate Dues
          </button>

          <button
            type="button"
            onClick={() => setShowCollectModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Quick Collect
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-surface-container-low border border-outline-variant/25 w-fit max-w-full no-print">
        {(
          [
            { id: 'ledger', label: 'Account Ledger' },
            { id: 'cashbook', label: 'Daily Cashbook' },
            { id: 'aging', label: 'Aging Defaulters' },
            { id: 'structure', label: 'Fee Structure & Khats' },
            { id: 'gateway', label: 'MFS Gateway API' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === tab.id
                ? 'bg-primary-container text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Live KPI Financial Overview (shown on Account Ledger) */}
      {subTab === 'ledger' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 no-print">
          <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/25 flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-on-surface-variant">Net Invoiced</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-on-surface mt-1">
                ৳{totalInvoiced.toLocaleString()}.00
              </div>
              <span className="text-[11px] text-on-surface-variant tabular-nums">
                {invoices.length} invoices{totalWaived > 0 ? ` · ৳${totalWaived.toLocaleString()} waived` : ''}
              </span>
            </div>
            <Receipt className="w-6 h-6 text-primary-container shrink-0" />
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/25 flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-on-surface-variant">Total Collected</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800 mt-1">
                ৳{totalCollected.toLocaleString()}.00
              </div>
              <span className="text-[11px] text-emerald-800 font-medium">Synced with Cashbook</span>
            </div>
            <Wallet className="w-6 h-6 text-emerald-800 shrink-0" />
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest border border-outline-variant/25 flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-on-surface-variant">Outstanding Dues</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
                ৳{totalOutstanding.toLocaleString()}.00
              </div>
              <span className="text-[11px] text-on-surface-variant tabular-nums">
                {invoices.filter((i) => i.status !== 'Paid' && i.status !== 'Waived').length} open invoice(s)
              </span>
            </div>
            <AlertTriangle className="w-6 h-6 text-red-700 shrink-0" />
          </div>
        </div>
      )}

      {subTab === 'ledger' && (
        <>
          {/* Filter and Search Bar */}
          <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-col md:flex-row items-center justify-between gap-4 no-print">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-on-surface-variant" />
              <input
                type="text"
                placeholder="Search invoice #, roll, or student name..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setInvoicePage(1);
                }}
                className="w-full pl-9 pr-4 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-on-surface-variant font-medium">Status:</span>
              <select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setInvoicePage(1);
                }}
                className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface"
              >
                <option value="all">All Statuses</option>
                <option value="Pending Verification">Pending Verification</option>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Waived">Waived</option>
                <option value="Unpaid">Unpaid / Due</option>
              </select>
            </div>
          </div>

          {/* Invoices Table */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden no-print">
            <div className="overflow-x-auto w-full">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant uppercase tracking-wider font-semibold">
                    <th className="py-3 px-4">Invoice No</th>
                    <th className="py-3 px-4">Student &amp; Roll</th>
                    <th className="py-3 px-4">Month / Session</th>
                    <th className="py-3 px-4">Payable</th>
                    <th className="py-3 px-4">Paid</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">TrxID / Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10 text-on-surface">
                  {pagedInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-surface-container-low/40 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-primary-container tabular-nums">
                        {inv.invoiceNo}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-semibold block">{inv.studentName}</span>
                        <span className="text-[11px] text-on-surface-variant font-mono">
                          Roll #{inv.rollNumber} • {inv.className} ({inv.sectionName})
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium">{inv.month}</div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          {inv.feeCategory && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                inv.feeCategory === 'Re-admission'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : inv.feeCategory === 'Admission'
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-surface-container text-on-surface-variant'
                              }`}
                            >
                              {inv.feeCategory}
                            </span>
                          )}
                          {inv.smsNotifiedAt && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-900 text-[10px] font-semibold">
                              SMS Logged
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold tabular-nums">৳{inv.totalPayable}</td>
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-800 tabular-nums">
                        ৳{inv.paidAmount}
                      </td>
                      <td className="py-3.5 px-4 font-semibold">{inv.paymentMethod || '—'}</td>
                      <td className="py-3.5 px-4 font-mono text-[11px]">
                        {inv.transactionId ? (
                          <div>
                            <span className="font-bold text-on-surface block">{inv.transactionId}</span>
                            <span className="text-on-surface-variant text-[10px]">{inv.paymentDate}</span>
                          </div>
                        ) : (
                          <span className="text-red-700 font-bold">Awaiting Payment</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-semibold">
                        <span
                          className={
                            inv.status === 'Paid'
                              ? 'text-emerald-800'
                              : inv.status === 'Pending Verification'
                              ? 'inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-bold'
                              : 'text-red-700'
                          }
                        >
                          {inv.status === 'Waived'
                            ? 'Waived'
                            : inv.status === 'Paid'
                            ? 'Paid'
                            : inv.status}
                        </span>
                        {inv.dueDate && inv.status !== 'Paid' && inv.status !== 'Waived' && (
                          <span className="block text-[10px] font-mono text-on-surface-variant mt-0.5 tabular-nums">
                            Due {inv.dueDate}
                          </span>
                        )}
                        {inv.waiverTotal ? (
                          <span className="block text-[10px] font-mono text-amber-800 mt-0.5 tabular-nums">
                            Waived ৳{inv.waiverTotal}
                          </span>
                        ) : null}
                        {inv.status === 'Pending Verification' && inv.submittedAmount ? (
                          <span className="block text-[10px] font-mono text-amber-800 mt-0.5">
                            Submitted: ৳{inv.submittedAmount}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setLedgerMode(inv.status === 'Paid' || inv.status === 'Waived' ? 'history' : 'collect');
                              setLedgerInvoice(inv);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-outline-variant/30 hover:bg-surface-container text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                            title="Partial payment, waiver, or ledger history"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Ledger
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceiptInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                            title="Print Half-and-Half Dual-Copy A4 Receipt"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                          {inv.status !== 'Paid' && inv.status !== 'Waived' && (
                            <button
                              type="button"
                              onClick={() => {
                                const remaining = Math.max(0, inv.totalPayable - (inv.paidAmount || 0));
                                const isPending = inv.status === 'Pending Verification';
                                const verifyAmount =
                                  isPending && inv.submittedAmount && inv.submittedAmount > 0
                                    ? inv.submittedAmount
                                    : remaining > 0
                                    ? remaining
                                    : inv.totalPayable;
                                const verifyMethod =
                                  isPending && inv.paymentMethod ? inv.paymentMethod : 'Cash';
                                const verifyTrx =
                                  isPending && inv.transactionId
                                    ? inv.transactionId
                                    : `CASH-${Date.now().toString().slice(-6)}`;
                                const settled = recordFeePayment({
                                  invoiceId: inv.id,
                                  studentId: inv.studentId,
                                  month: inv.month,
                                  amount: verifyAmount,
                                  method: verifyMethod,
                                  transactionId: verifyTrx,
                                });
                                if (settled) {
                                  setReceiptInvoice(settled);
                                  setInvoiceListRefreshKey((k) => k + 1);
                                  showToast(
                                    isPending
                                      ? `Verified ৳${verifyAmount} (${verifyMethod}) for ${settled.studentName}.`
                                      : `Marked ৳${verifyAmount} paid for ${settled.studentName}.`
                                  );
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                inv.status === 'Pending Verification'
                                  ? 'bg-amber-100 text-amber-950 hover:bg-amber-200'
                                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              }`}
                            >
                              {inv.status === 'Pending Verification' ? 'Verify' : 'Mark Paid'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(totalInvoiceCount > INVOICES_PER_PAGE || invoiceListLoading) && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-outline-variant/20 bg-surface-container-low/50 text-xs text-on-surface-variant">
                <span>
                  {invoiceListLoading
                    ? 'Loading page from server...'
                    : `Showing ${totalInvoiceCount === 0 ? 0 : (safeInvoicePage - 1) * INVOICES_PER_PAGE + 1}–${Math.min(
                        safeInvoicePage * INVOICES_PER_PAGE,
                        totalInvoiceCount
                      )} of ${totalInvoiceCount} invoices`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeInvoicePage <= 1 || invoiceListLoading}
                    onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-outline-variant/40 bg-white text-on-surface font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-mono font-semibold text-on-surface">
                    {safeInvoicePage} / {totalInvoicePages}
                  </span>
                  <button
                    type="button"
                    disabled={safeInvoicePage >= totalInvoicePages || invoiceListLoading}
                    onClick={() => setInvoicePage((p) => Math.min(totalInvoicePages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-outline-variant/40 bg-white text-on-surface font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {subTab === 'cashbook' && <CashbookPanel cmsConfig={cmsConfig} />}

      {subTab === 'aging' && (
        <AgingDefaultersPanel cmsConfig={cmsConfig} academicClasses={academicClasses} />
      )}

      {subTab === 'structure' && (
        <FeeStructurePanel
          academicClasses={academicClasses}
          activeAcademicYear={instituteRules.activeAcademicYear || String(new Date().getFullYear())}
          onNotify={showToast}
        />
      )}

      {/* MFS GATEWAY CONFIGURATION PANEL */}
      {subTab === 'gateway' && (
        <form
          onSubmit={handleSaveGateway}
          className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-6 space-y-6 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/20 pb-4">
            <div>
              <h2 className="text-base font-bold text-on-surface">
                Bangladesh MFS Gateway Integration (bKash · Nagad · Rocket)
              </h2>
              <p className="text-on-surface-variant mt-0.5">
                Configure merchant credentials used when authenticated students pay tuition inside their Student Portal.
              </p>
            </div>
            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">Default Tuition Fee (৳)</label>
              <input
                type="number"
                value={gatewayDraft.defaultMonthlyFee}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    defaultMonthlyFee: parseInt(e.target.value, 10) || 2400,
                  })
                }
                className="w-32 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-on-surface">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Server Gateway Readiness:{' '}
                <strong>bKash</strong> ({mfsCaps?.bkashLive ? 'Live API Ready' : 'Manual TrxID'}) &bull;{' '}
                <strong>Nagad</strong> ({mfsCaps?.nagadLive ? 'Env Set (Manual TrxID)' : 'Manual TrxID'}) &bull;{' '}
                <strong>Rocket</strong> ({mfsCaps?.rocketLive ? 'Env Set (Manual TrxID)' : 'Manual TrxID'}) &bull;{' '}
                <strong>Janata Pay</strong> ({mfsCaps?.janataPayLive ? 'Live API Ready' : 'Adapter Ready'}) &bull;{' '}
                <strong>SSLCommerz</strong> ({mfsCaps?.sslcommerzLive ? 'Live API Ready' : 'Not Configured'}) &bull;{' '}
                <strong>Webhook</strong> ({mfsCaps?.webhookSecretConfigured ? 'Signed' : 'Secret Missing'}) &bull;{' '}
                <strong>Egress Proxy</strong> ({mfsCaps?.proxyConfigured ? 'Configured' : 'Dynamic IP'}) &bull;{' '}
                <strong>IP Allowlist</strong> ({mfsCaps?.inboundIpAllowlistConfigured ? 'Active' : 'Open (Signature)'}) &bull;{' '}
                <strong>SMS</strong> ({mfsCaps?.smsLive ? 'Live API Ready' : 'Not Configured'})
              </span>
            </div>
            <span className="text-[11px] text-on-surface-variant">
              Callback / IPN URL: <code className="font-mono font-semibold text-on-surface">/api/payments/callback</code> &bull; Enable only the methods your institute accepts; secrets stay server-side in environment variables.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* bKash */}
            <div className="p-5 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-pink-700">bKash Merchant API</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gatewayDraft.bkash.enabled}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        bkash: { ...gatewayDraft.bkash, enabled: e.target.checked },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <div>
                <label className="block font-semibold mb-1">Merchant Wallet</label>
                <input
                  type="text"
                  value={gatewayDraft.bkash.merchantNumber}
                  onChange={(e) =>
                    setGatewayDraft({
                      ...gatewayDraft,
                      bkash: { ...gatewayDraft.bkash, merchantNumber: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">App Key Identifier</label>
                <input
                  type="text"
                  value={gatewayDraft.bkash.appKey}
                  onChange={(e) =>
                    setGatewayDraft({
                      ...gatewayDraft,
                      bkash: { ...gatewayDraft.bkash, appKey: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
            </div>

            {/* Nagad */}
            <div className="p-5 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-orange-700">Nagad Merchant API</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gatewayDraft.nagad.enabled}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        nagad: { ...gatewayDraft.nagad, enabled: e.target.checked },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <div>
                <label className="block font-semibold mb-1">Merchant Wallet</label>
                <input
                  type="text"
                  value={gatewayDraft.nagad.merchantNumber}
                  onChange={(e) =>
                    setGatewayDraft({
                      ...gatewayDraft,
                      nagad: { ...gatewayDraft.nagad, merchantNumber: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Merchant ID</label>
                <input
                  type="text"
                  value={gatewayDraft.nagad.merchantId}
                  onChange={(e) =>
                    setGatewayDraft({
                      ...gatewayDraft,
                      nagad: { ...gatewayDraft.nagad, merchantId: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
            </div>

            {/* Rocket */}
            <div className="p-5 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-purple-800">DBBL Rocket Biller</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gatewayDraft.rocket.enabled}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        rocket: { ...gatewayDraft.rocket, enabled: e.target.checked },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <div>
                <label className="block font-semibold mb-1">Merchant Account</label>
                <input
                  type="text"
                  value={gatewayDraft.rocket.merchantNumber}
                  onChange={(e) =>
                    setGatewayDraft({
                      ...gatewayDraft,
                      rocket: { ...gatewayDraft.rocket, merchantNumber: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Biller ID</label>
                <input
                  type="text"
                  value={gatewayDraft.rocket.billerId}
                  onChange={(e) =>
                    setGatewayDraft({
                      ...gatewayDraft,
                      rocket: { ...gatewayDraft.rocket, billerId: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Extended Bank & Offline Payment Providers */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Janata Pay */}
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-emerald-800">Janata Pay</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gatewayDraft.janataPay?.enabled)}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        janataPay: {
                          merchantId: gatewayDraft.janataPay?.merchantId || '',
                          accountNumber: gatewayDraft.janataPay?.accountNumber || '',
                          mode: gatewayDraft.janataPay?.mode || 'Sandbox',
                          enabled: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <input
                type="text"
                placeholder="Merchant ID"
                value={gatewayDraft.janataPay?.merchantId || ''}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    janataPay: {
                      enabled: Boolean(gatewayDraft.janataPay?.enabled),
                      accountNumber: gatewayDraft.janataPay?.accountNumber || '',
                      mode: gatewayDraft.janataPay?.mode || 'Sandbox',
                      merchantId: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
              />
              <input
                type="text"
                placeholder="Bank Account / Ref"
                value={gatewayDraft.janataPay?.accountNumber || ''}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    janataPay: {
                      enabled: Boolean(gatewayDraft.janataPay?.enabled),
                      merchantId: gatewayDraft.janataPay?.merchantId || '',
                      mode: gatewayDraft.janataPay?.mode || 'Sandbox',
                      accountNumber: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
              />
            </div>

            {/* SSLCommerz */}
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-sky-800">SSLCommerz</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gatewayDraft.sslcommerz?.enabled)}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        sslcommerz: {
                          storeLabel: gatewayDraft.sslcommerz?.storeLabel || '',
                          mode: gatewayDraft.sslcommerz?.mode || 'Sandbox',
                          enabled: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <input
                type="text"
                placeholder="Public Store Label"
                value={gatewayDraft.sslcommerz?.storeLabel || ''}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    sslcommerz: {
                      enabled: Boolean(gatewayDraft.sslcommerz?.enabled),
                      mode: gatewayDraft.sslcommerz?.mode || 'Sandbox',
                      storeLabel: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30"
              />
              <span className="block text-[11px] text-on-surface-variant">
                Credentials managed via server env vars.
              </span>
            </div>

            {/* Bank Slip */}
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-800">Bank Deposit Slip</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gatewayDraft.bankSlip?.enabled)}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        bankSlip: {
                          bankName: gatewayDraft.bankSlip?.bankName || '',
                          accountName: gatewayDraft.bankSlip?.accountName || '',
                          accountNumber: gatewayDraft.bankSlip?.accountNumber || '',
                          branch: gatewayDraft.bankSlip?.branch || '',
                          routingNumber: gatewayDraft.bankSlip?.routingNumber || '',
                          enabled: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <input
                type="text"
                placeholder="Bank Name & Branch"
                value={gatewayDraft.bankSlip?.bankName || ''}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    bankSlip: {
                      enabled: Boolean(gatewayDraft.bankSlip?.enabled),
                      accountName: gatewayDraft.bankSlip?.accountName || '',
                      accountNumber: gatewayDraft.bankSlip?.accountNumber || '',
                      branch: gatewayDraft.bankSlip?.branch || '',
                      routingNumber: gatewayDraft.bankSlip?.routingNumber || '',
                      bankName: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30"
              />
              <input
                type="text"
                placeholder="Account Number"
                value={gatewayDraft.bankSlip?.accountNumber || ''}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    bankSlip: {
                      enabled: Boolean(gatewayDraft.bankSlip?.enabled),
                      bankName: gatewayDraft.bankSlip?.bankName || '',
                      accountName: gatewayDraft.bankSlip?.accountName || '',
                      branch: gatewayDraft.bankSlip?.branch || '',
                      routingNumber: gatewayDraft.bankSlip?.routingNumber || '',
                      accountNumber: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
              />
            </div>

            {/* Cash Counter */}
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-amber-800">Cash Counter</h3>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gatewayDraft.cashCounter?.enabled ?? true}
                    onChange={(e) =>
                      setGatewayDraft({
                        ...gatewayDraft,
                        cashCounter: {
                          instructions: gatewayDraft.cashCounter?.instructions || '',
                          enabled: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <input
                type="text"
                placeholder="Counter note / hours"
                value={gatewayDraft.cashCounter?.instructions || ''}
                onChange={(e) =>
                  setGatewayDraft({
                    ...gatewayDraft,
                    cashCounter: {
                      enabled: gatewayDraft.cashCounter?.enabled ?? true,
                      instructions: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-bold cursor-pointer"
            >
              Save Payment Provider Configuration
            </button>
          </div>
        </form>
      )}

      {/* Bulk Generate Monthly Invoices Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs no-print">
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-5 border border-outline-variant/25">
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/15">
              <h3 className="text-base font-bold text-on-surface">Generate Monthly Itemized Invoices</h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleBulkGenerate} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Target Class</label>
                <select
                  value={bulkClass}
                  onChange={(e) => setBulkClass(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                >
                  <option value="ALL">All Active Classes ({students.length} students)</option>
                  {deduplicateClassesByName(academicClasses).map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Billing Month</label>
                  <input
                    type="text"
                    required
                    value={bulkMonth}
                    onChange={(e) => setBulkMonth(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Due Date (optional)</label>
                  <input
                    type="date"
                    value={bulkDueDate}
                    onChange={(e) => setBulkDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-container-low/70 border border-outline-variant/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkUseStructure}
                  onChange={(e) => setBulkUseStructure(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-on-surface">Use Class Fee Structure (Khat-wise)</strong>
                  <span className="text-[11px] text-on-surface-variant">
                    Automatically pulls monthly Khats defined under Fee Structure &amp; Khats. Uses the fallback amount below if a class has no structure yet.
                  </span>
                </span>
              </label>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">
                  Fallback Tuition Amount (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={bulkAmount}
                  onChange={(e) => setBulkAmount(parseInt(e.target.value, 10) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums font-bold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowBulkModal(false)} className="px-4 py-2 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkGenerating}
                  className="px-5 py-2 rounded-lg bg-secondary text-on-secondary font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {bulkGenerating ? 'Generating...' : 'Issue Invoices'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {showCollectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs no-print">
          <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/15">
              <h3 className="font-title-lg text-title-lg font-bold text-on-surface">
                Collect Student Fee &amp; Record MFS
              </h3>
              <button
                type="button"
                onClick={() => setShowCollectModal(false)}
                className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleCollectSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  Select Student
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm font-semibold"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      Roll #{s.rollNumber} - {s.fullName} ({s.className})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                    Billing Month
                  </label>
                  <input
                    type="text"
                    value={feeMonth}
                    onChange={(e) => setFeeMonth(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                    Payable Amount (৳)
                  </label>
                  <input
                    type="number"
                    value={amountPayable}
                    onChange={(e) => setAmountPayable(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm font-bold font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {(['bKash', 'Nagad', 'Rocket', 'Bank', 'Cash'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        paymentMethod === m
                          ? 'bg-primary-container text-on-primary border-primary-container shadow-xs'
                          : 'bg-surface-container-low border-outline-variant/30 text-on-surface'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                  MFS / Bank Transaction ID (TrxID)
                </label>
                <input
                  type="text"
                  placeholder="Leave blank to auto-generate reference"
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-mono"
                />
              </div>

              <div className="pt-3 flex justify-end gap-3 border-t border-outline-variant/15">
                <button
                  type="button"
                  onClick={() => setShowCollectModal(false)}
                  className="px-4 py-2 rounded-xl text-on-surface-variant hover:bg-surface-container text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-bold shadow-md hover:bg-primary cursor-pointer"
                >
                  Record Payment &amp; Issue Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Per-Invoice Ledger Modal (Partial Payments, Waivers, Immutable History & Reversals) */}
      {ledgerInvoice && (
        <InvoiceLedgerModal
          invoice={ledgerInvoice}
          isSuperAdmin={isSuperAdmin}
          initialMode={ledgerMode}
          onClose={() => setLedgerInvoice(null)}
          onUpdated={(updatedInvoice, message) => {
            setLedgerInvoice(updatedInvoice);
            showToast(message);
            void refreshFromServer();
          }}
        />
      )}

      {/* Printable Single-Page A4 Dual-Copy Money Receipt Modal */}
      {receiptInvoice && (
        <DualCopyPaymentReceiptModal
          cmsConfig={cmsConfig}
          invoice={receiptInvoice}
          application={
            receiptInvoice.applicationId
              ? admissions.find((a) => a.id === receiptInvoice.applicationId) || null
              : null
          }
          onClose={() => setReceiptInvoice(null)}
        />
      )}
    </div>
  );
}
