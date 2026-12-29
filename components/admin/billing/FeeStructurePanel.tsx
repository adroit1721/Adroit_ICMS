'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, Save, Trash2 } from 'lucide-react';
import {
  AcademicClass,
  ClassFeeStructure,
  ClassFeeStructureItem,
  FeeHead,
  FeeHeadFrequency,
} from '@/lib/types';
import { deduplicateClassesByName } from '@/lib/academic-helpers';

const FREQ_LABEL: Record<FeeHeadFrequency, string> = {
  monthly: 'Monthly',
  annual: 'Annual',
  exam: 'Per Exam',
  one_time: 'One-Time',
};

export default function FeeStructurePanel({
  academicClasses,
  activeAcademicYear,
  onNotify,
}: {
  academicClasses: AcademicClass[];
  activeAcademicYear: string;
  onNotify: (msg: string) => void;
}) {
  const uniqueClasses = deduplicateClassesByName(academicClasses);
  const [feeHeads, setFeeHeads] = useState<FeeHead[]>([]);
  const [structures, setStructures] = useState<ClassFeeStructure[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Selected class structure draft
  const [selectedClass, setSelectedClass] = useState(uniqueClasses[0]?.name || 'Class 6');
  const [selectedYear, setSelectedYear] = useState(activeAcademicYear || String(new Date().getFullYear()));
  const [dueDayOfMonth, setDueDayOfMonth] = useState(10);
  const [lateFeeAmount, setLateFeeAmount] = useState(50);
  const [draftItems, setDraftItems] = useState<ClassFeeStructureItem[]>([]);
  const [copyTargetClass, setCopyTargetClass] = useState('');

  // Add/Edit Khat form
  const [khatCode, setKhatCode] = useState('');
  const [khatName, setKhatName] = useState('');
  const [khatBangla, setKhatBangla] = useState('');
  const [khatFreq, setKhatFreq] = useState<FeeHeadFrequency>('monthly');
  const [khatDefaultAmt, setKhatDefaultAmt] = useState(500);
  const [editingKhatId, setEditingKhatId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/billing/fee-structures', { credentials: 'include' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFeeHeads(Array.isArray(data.feeHeads) ? data.feeHeads : []);
        setStructures(Array.isArray(data.structures) ? data.structures : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const match =
      structures.find((s) => s.className === selectedClass && s.academicYear === selectedYear) ||
      structures.find((s) => s.className === selectedClass);
    if (match) {
      setDraftItems(match.items || []);
      setDueDayOfMonth(match.dueDayOfMonth || 10);
      setLateFeeAmount(match.lateFeeAmount || 0);
    } else {
      setDraftItems([]);
      setDueDayOfMonth(10);
      setLateFeeAmount(50);
    }
  }, [selectedClass, selectedYear, structures]);

  const handleSaveKhat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/billing/fee-heads', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          id: editingKhatId || undefined,
          code: khatCode,
          name: khatName,
          banglaName: khatBangla,
          frequency: khatFreq,
          defaultAmount: khatDefaultAmt,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Could not save fee head.');
        return;
      }
      setFeeHeads(data.feeHeads || []);
      setEditingKhatId(null);
      setKhatCode('');
      setKhatName('');
      setKhatBangla('');
      setKhatDefaultAmt(500);
      onNotify(editingKhatId ? 'Fee head (Khat) updated.' : 'New fee head (Khat) added.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleKhat = async (head: FeeHead) => {
    const res = await fetch('/api/billing/fee-heads', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
      body: JSON.stringify({ action: 'toggle', id: head.id, isActive: !head.isActive }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setFeeHeads(data.feeHeads || []);
      onNotify(`${head.name} ${head.isActive ? 'disabled' : 'enabled'}.`);
    }
  };

  const addKhatToClass = (head: FeeHead) => {
    if (draftItems.some((i) => i.feeHeadId === head.id)) return;
    setDraftItems([
      ...draftItems,
      {
        feeHeadId: head.id,
        feeHeadCode: head.code,
        feeHeadName: head.name,
        amount: head.defaultAmount,
        frequency: head.frequency,
      },
    ]);
  };

  const handleSaveStructure = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/billing/fee-structures', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          className: selectedClass,
          academicYear: selectedYear,
          dueDayOfMonth,
          lateFeeAmount,
          items: draftItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Could not save class fee structure.');
        return;
      }
      await loadAll();
      onNotify(`Saved fee structure for ${selectedClass} (${selectedYear}).`);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyToClass = async () => {
    if (!copyTargetClass || copyTargetClass === selectedClass) return;
    setSaving(true);
    try {
      const res = await fetch('/api/billing/fee-structures', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'erp-client' },
        body: JSON.stringify({
          className: copyTargetClass,
          academicYear: selectedYear,
          dueDayOfMonth,
          lateFeeAmount,
          items: draftItems,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        await loadAll();
        onNotify(`Copied ${selectedClass} fee structure to ${copyTargetClass}.`);
        setCopyTargetClass('');
      }
    } finally {
      setSaving(false);
    }
  };

  const monthlyTotal = draftItems
    .filter((i) => i.frequency === 'monthly')
    .reduce((s, i) => s + Number(i.amount || 0), 0);
  const annualTotal = draftItems
    .filter((i) => i.frequency !== 'monthly')
    .reduce((s, i) => s + Number(i.amount || 0), 0);

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-on-surface-variant">
        Loading fee heads (Khats) and class fee structures...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Class Fee Structure Builder */}
      <div className="xl:col-span-7 rounded-xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-on-surface">Class-wise Fee Structure</h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Assign monthly, exam, annual, and one-time Khat amounts for bulk invoicing.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-medium text-on-surface"
            >
              {uniqueClasses.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-24 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-mono tabular-nums"
              aria-label="Academic Year"
            />
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Due day & Late Fine */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                Due Day (1–28)
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={dueDayOfMonth}
                onChange={(e) => setDueDayOfMonth(Number(e.target.value) || 10)}
                className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                Default Late Fine (৳)
              </label>
              <input
                type="number"
                min={0}
                value={lateFeeAmount}
                onChange={(e) => setLateFeeAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums"
              />
            </div>
            <div>
              <div className="text-[11px] font-medium text-on-surface-variant mb-1">Monthly Sum</div>
              <div className="py-1.5 text-sm font-bold font-mono tabular-nums text-emerald-800">
                ৳{monthlyTotal.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-on-surface-variant mb-1">Other Khats</div>
              <div className="py-1.5 text-sm font-bold font-mono tabular-nums text-on-surface">
                ৳{annualTotal.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Assigned Items Table */}
          <div className="border border-outline-variant/20 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-medium border-b border-outline-variant/20">
                  <th className="py-2 px-3">Fee Head (Khat)</th>
                  <th className="py-2 px-3">Frequency</th>
                  <th className="py-2 px-3 text-right">Amount (৳)</th>
                  <th className="py-2 px-3 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15">
                {draftItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-on-surface-variant">
                      No Khats assigned to {selectedClass} yet. Pick from the Khat directory to add.
                    </td>
                  </tr>
                ) : (
                  draftItems.map((item, idx) => (
                    <tr key={item.feeHeadId}>
                      <td className="py-2 px-3 font-medium">
                        {item.feeHeadName}
                        {item.feeHeadCode && (
                          <span className="text-[11px] text-on-surface-variant font-mono ml-1.5">
                            {item.feeHeadCode}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={item.frequency}
                          onChange={(e) => {
                            const next = [...draftItems];
                            next[idx] = { ...item, frequency: e.target.value as FeeHeadFrequency };
                            setDraftItems(next);
                          }}
                          className="px-2 py-1 rounded bg-surface-container-low border border-outline-variant/30 text-[11px]"
                        >
                          {Object.entries(FREQ_LABEL).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={item.amount}
                          onChange={(e) => {
                            const next = [...draftItems];
                            next[idx] = { ...item, amount: Math.max(0, Number(e.target.value) || 0) };
                            setDraftItems(next);
                          }}
                          className="w-24 text-right px-2 py-1 rounded bg-surface-container-low border border-outline-variant/30 font-mono tabular-nums font-semibold"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftItems(draftItems.filter((x) => x.feeHeadId !== item.feeHeadId))
                          }
                          className="p-1 rounded hover:bg-red-50 text-red-700 cursor-pointer"
                          aria-label={`Remove ${item.feeHeadName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Quick Add Active Khats */}
          <div>
            <div className="text-[11px] font-medium text-on-surface-variant mb-2">
              Quick-add active Khat to {selectedClass}:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {feeHeads
                .filter((h) => h.isActive && !draftItems.some((d) => d.feeHeadId === h.id))
                .map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => addKhatToClass(h)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-[11px] font-medium text-on-surface cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    {h.name} (৳{h.defaultAmount})
                  </button>
                ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant/20">
            <div className="flex items-center gap-2">
              <select
                value={copyTargetClass}
                onChange={(e) => setCopyTargetClass(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs"
              >
                <option value="">Copy structure to...</option>
                {uniqueClasses
                  .filter((c) => c.name !== selectedClass)
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!copyTargetClass || draftItems.length === 0 || saving}
                onClick={() => void handleCopyToClass()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant/30 text-xs font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveStructure()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary-container text-on-primary text-xs font-semibold hover:bg-primary disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Save {selectedClass} Structure
            </button>
          </div>
        </div>
      </div>

      {/* Right: Configurable Khat Directory */}
      <div className="xl:col-span-5 rounded-xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant/20">
          <h3 className="text-sm font-semibold text-on-surface">Fee Heads (Khats)</h3>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Define reusable institutional fee accounts for Cashbook reporting.
          </p>
        </div>

        <form onSubmit={handleSaveKhat} className="p-4 border-b border-outline-variant/20 bg-surface-container-low/40 space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              required
              placeholder="Code (e.g. ICT)"
              value={khatCode}
              onChange={(e) => setKhatCode(e.target.value.toUpperCase())}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono"
            />
            <input
              type="text"
              required
              placeholder="Khat Name"
              value={khatName}
              onChange={(e) => setKhatName(e.target.value)}
              className="col-span-2 px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="Bangla Name (optional)"
              value={khatBangla}
              onChange={(e) => setKhatBangla(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
            />
            <select
              value={khatFreq}
              onChange={(e) => setKhatFreq(e.target.value as FeeHeadFrequency)}
              className="px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30"
            >
              {Object.entries(FREQ_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              required
              placeholder="Amount"
              value={khatDefaultAmt}
              onChange={(e) => setKhatDefaultAmt(Number(e.target.value) || 0)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono tabular-nums"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            {editingKhatId && (
              <button
                type="button"
                onClick={() => {
                  setEditingKhatId(null);
                  setKhatCode('');
                  setKhatName('');
                  setKhatBangla('');
                  setKhatDefaultAmt(500);
                }}
                className="px-3 py-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg bg-secondary text-on-secondary font-semibold cursor-pointer"
            >
              {editingKhatId ? 'Update Khat' : 'Add Khat'}
            </button>
          </div>
        </form>

        <div className="divide-y divide-outline-variant/15 max-h-[420px] overflow-y-auto">
          {feeHeads.map((h) => (
            <div
              key={h.id}
              className={`px-4 py-3 flex items-center justify-between gap-3 text-xs ${
                h.isActive ? '' : 'opacity-55'
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold text-on-surface truncate">
                  {h.name}
                  {h.banglaName && (
                    <span className="text-on-surface-variant font-normal ml-1.5">({h.banglaName})</span>
                  )}
                </div>
                <div className="text-[11px] text-on-surface-variant font-mono tabular-nums">
                  {h.code} · {FREQ_LABEL[h.frequency]} · Default ৳{h.defaultAmount.toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingKhatId(h.id);
                    setKhatCode(h.code);
                    setKhatName(h.name);
                    setKhatBangla(h.banglaName || '');
                    setKhatFreq(h.frequency);
                    setKhatDefaultAmt(h.defaultAmount);
                  }}
                  className="text-[11px] font-medium text-primary-container hover:underline cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleKhat(h)}
                  className="text-[11px] font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  {h.isActive ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
