import crypto from 'node:crypto';
import { Db } from 'mongodb';
import { COLLECTIONS } from './mongodb';
import {
  AdmissionFeeItem,
  FeeHead,
  PaymentKhatAllocation,
  PaymentLedgerMethod,
  PaymentTransaction,
  StudentInvoice,
} from '@/lib/types';

export function getTodayDateBD(): string {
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

export function getMonthStartDateBD(): string {
  const today = getTodayDateBD();
  return `${today.slice(0, 7)}-01`;
}

export function isValidDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function daysBetweenDates(olderDate: string, newerDate: string): number {
  const a = Date.parse(`${olderDate.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${newerDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / (24 * 60 * 60 * 1000)));
}

export function computeDefaultDueDate(monthLabel: string, dueDayOfMonth = 10, fallbackDate?: string): string {
  const safeDay = Math.max(1, Math.min(28, Math.round(dueDayOfMonth || 10)));
  const parsed = Date.parse(`1 ${monthLabel}`);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}-${String(safeDay).padStart(2, '0')}`;
  }
  const base = fallbackDate && isValidDateString(fallbackDate) ? fallbackDate : getTodayDateBD();
  return `${base.slice(0, 7)}-${String(safeDay).padStart(2, '0')}`;
}

export function generateReceiptNo(prefix = 'RCP'): string {
  const datePart = getTodayDateBD().replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

export function generateLedgerId(prefix = 'tx'): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export function stripId<T extends Record<string, unknown>>(doc: T): Omit<T, '_id'> {
  const copy = { ...doc };
  delete (copy as { _id?: unknown })._id;
  return copy;
}

export function buildInvoiceDedupKey(studentId: string, month: string): string {
  return `${String(studentId || '').trim()}::${String(month || '').trim().toLowerCase()}`;
}

interface InvoiceCounterDoc {
  _id: string;
  seq: number;
}

/**
 * Atomically reserves a contiguous block of sequential invoice numbers (`INV-YYYY-NNNN` or `INV-NNNN`)
 * using MongoDB findOneAndUpdate `$inc`, safe under concurrent bulk-generation clicks.
 */
export async function allocateInvoiceNoBatch(db: Db, count: number): Promise<string[]> {
  if (count <= 0) return [];
  const metaCol = db.collection<InvoiceCounterDoc>(COLLECTIONS.SYNC_META);
  const year = getTodayDateBD().slice(0, 4);
  const counterId = `invoice_seq_${year}`;

  const existingMeta = await metaCol.findOne({ _id: counterId });
  if (!existingMeta) {
    const existingInvoices = await db
      .collection<StudentInvoice>(COLLECTIONS.INVOICES)
      .find({}, { projection: { invoiceNo: 1 } })
      .toArray();
    let maxSeq = 1000;
    for (const inv of existingInvoices) {
      const m = String(inv.invoiceNo || '').match(/(\d+)$/);
      if (m) {
        const parsed = parseInt(m[1], 10);
        if (Number.isFinite(parsed) && parsed > maxSeq && parsed < 90_000_000) {
          maxSeq = parsed;
        }
      }
    }
    await metaCol.updateOne(
      { _id: counterId },
      { $setOnInsert: { seq: maxSeq } },
      { upsert: true }
    );
  }

  const res = await metaCol.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: count } },
    { upsert: true, returnDocument: 'after' }
  );
  const endSeq = typeof res?.seq === 'number' ? res.seq : 1000 + count;
  const startSeq = endSeq - count + 1;
  return Array.from({ length: count }, (_, idx) => `INV-${year}-${String(startSeq + idx).padStart(4, '0')}`);
}

export const DEFAULT_FEE_HEADS: Omit<FeeHead, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'khat-tuition',
    code: 'TUITION',
    name: 'Monthly Tuition Fee',
    banglaName: 'মাসিক বেতন',
    frequency: 'monthly',
    defaultAmount: 1500,
    isActive: true,
    order: 1,
    description: 'Regular monthly academic tuition fee.',
  },
  {
    id: 'khat-session',
    code: 'SESSION',
    name: 'Session & Development Fee',
    banglaName: 'সেশন ও উন্নয়ন ফি',
    frequency: 'annual',
    defaultAmount: 2000,
    isActive: true,
    order: 2,
    description: 'Annual session charge and campus development fund.',
  },
  {
    id: 'khat-exam',
    code: 'EXAM',
    name: 'Examination Fee',
    banglaName: 'পরীক্ষার ফি',
    frequency: 'exam',
    defaultAmount: 600,
    isActive: true,
    order: 3,
    description: 'Half-yearly, annual, or test examination fee.',
  },
  {
    id: 'khat-ict-lab',
    code: 'LAB',
    name: 'Science / ICT Lab Fee',
    banglaName: 'বিজ্ঞান ও আইসিটি ল্যাব ফি',
    frequency: 'monthly',
    defaultAmount: 200,
    isActive: true,
    order: 4,
    description: 'Practical lab equipment and computer maintenance fee.',
  },
  {
    id: 'khat-library',
    code: 'LIBRARY',
    name: 'Library Fee',
    banglaName: 'গ্রন্থাগার ফি',
    frequency: 'annual',
    defaultAmount: 300,
    isActive: true,
    order: 5,
    description: 'Annual reading room and library book maintenance.',
  },
  {
    id: 'khat-transport',
    code: 'TRANSPORT',
    name: 'Transport Fee',
    banglaName: 'পরিবহন ফি',
    frequency: 'monthly',
    defaultAmount: 800,
    isActive: true,
    order: 6,
    description: 'School bus / transport conveyance fee.',
  },
  {
    id: 'khat-sports',
    code: 'SPORTS',
    name: 'Sports & Cultural Fee',
    banglaName: 'ক্রীড়া ও সাংস্কৃতিক ফি',
    frequency: 'annual',
    defaultAmount: 250,
    isActive: true,
    order: 7,
    description: 'Annual sports, scout, and cultural program fund.',
  },
  {
    id: 'khat-late-fine',
    code: 'FINE',
    name: 'Late Fine',
    banglaName: 'বিলম্ব জরিমানা',
    frequency: 'one_time',
    defaultAmount: 50,
    isActive: true,
    order: 8,
    description: 'Penalty applied on overdue invoices past due date.',
  },
  {
    id: 'khat-admission',
    code: 'ADMISSION',
    name: 'Admission / Re-admission Fee',
    banglaName: 'ভর্তি / পুনঃভর্তি ফি',
    frequency: 'one_time',
    defaultAmount: 3000,
    isActive: true,
    order: 9,
    description: 'One-time enrollment or annual promotion re-admission charge.',
  },
];

export async function ensureDefaultFeeHeads(db: Db): Promise<FeeHead[]> {
  const col = db.collection<FeeHead>(COLLECTIONS.FEE_HEADS);
  const count = await col.countDocuments();
  if (count === 0) {
    const now = new Date().toISOString();
    const docs: FeeHead[] = DEFAULT_FEE_HEADS.map((h) => ({
      ...h,
      createdAt: now,
      updatedAt: now,
    }));
    await col.insertMany(docs);
    return docs;
  }
  const rows = await col.find({}).sort({ order: 1, name: 1 }).toArray();
  return rows.map((r) => stripId(r as unknown as Record<string, unknown>) as unknown as FeeHead);
}

/**
 * Allocates a payment, waiver, or reversal amount deterministically across invoice fee heads (Khats)
 * so Cashbook Khat totals reconcile 1:1 with the receipt amount.
 */
export function allocateAmountAcrossKhats(
  invoice: Pick<StudentInvoice, 'feeBreakdown' | 'feeCategory' | 'month' | 'totalPayable' | 'grossPayable'>,
  amount: number
): PaymentKhatAllocation[] {
  const cleanAmount = Math.max(0, Math.round(amount * 100) / 100);
  if (cleanAmount <= 0) return [];

  const breakdown: AdmissionFeeItem[] = Array.isArray(invoice.feeBreakdown)
    ? invoice.feeBreakdown.filter((i) => i && i.label && Number(i.amount) > 0)
    : [];

  if (breakdown.length === 0) {
    const fallbackLabel =
      invoice.feeCategory === 'Admission'
        ? 'Admission Fee'
        : invoice.feeCategory === 'Re-admission'
        ? 'Re-admission Fee'
        : invoice.month
        ? `Tuition Fee (${invoice.month})`
        : 'Tuition Fee';
    return [{ label: fallbackLabel, amount: cleanAmount }];
  }

  const totalBreakdown = breakdown.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  if (totalBreakdown <= 0) {
    return [{ label: breakdown[0].label, amount: cleanAmount }];
  }

  // Exact proportional split rounded to nearest integer BDT with residual on the largest item
  const rawAlloc = breakdown.map((item) => {
    const share = (Number(item.amount || 0) / totalBreakdown) * cleanAmount;
    return {
      label: item.label.trim(),
      amount: Math.floor(share),
      frac: share - Math.floor(share),
    };
  });

  let remaining = Math.round(cleanAmount - rawAlloc.reduce((s, r) => s + r.amount, 0));
  const indicesByFrac = rawAlloc
    .map((r, i) => ({ i, frac: r.frac }))
    .sort((a, b) => b.frac - a.frac);
  let ptr = 0;
  while (remaining > 0 && indicesByFrac.length > 0) {
    rawAlloc[indicesByFrac[ptr % indicesByFrac.length].i].amount += 1;
    remaining -= 1;
    ptr += 1;
  }

  return rawAlloc
    .filter((r) => r.amount > 0)
    .map((r) => ({ label: r.label, amount: r.amount }));
}

export interface InvoiceReconciliation {
  grossPayable: number;
  waiverTotal: number;
  netPayable: number;
  paidAmount: number;
  dueAmount: number;
  status: StudentInvoice['status'];
}

/**
 * Computes authoritative invoice totals from immutable `payment_transactions` records.
 */
export function reconcileInvoiceFromTransactions(
  invoice: StudentInvoice,
  transactions: PaymentTransaction[]
): InvoiceReconciliation {
  const grossPayable =
    typeof invoice.grossPayable === 'number' && invoice.grossPayable >= 0
      ? invoice.grossPayable
      : Array.isArray(invoice.feeBreakdown) && invoice.feeBreakdown.length > 0
      ? invoice.feeBreakdown.reduce((s, i) => s + Number(i.amount || 0), 0)
      : Number(invoice.totalPayable || 0) + Number(invoice.waiverTotal || 0);

  let paidAmount = 0;
  let waiverTotal = 0;

  for (const tx of transactions) {
    const amt = Math.max(0, Number(tx.amount || 0));
    if (tx.kind === 'payment') {
      paidAmount += amt;
    } else if (tx.kind === 'waiver') {
      waiverTotal += amt;
    } else if (tx.kind === 'reversal') {
      if (tx.reversesKind === 'waiver') {
        waiverTotal -= amt;
      } else {
        paidAmount -= amt;
      }
    }
  }

  waiverTotal = Math.max(0, Math.min(grossPayable, Math.round(waiverTotal * 100) / 100));
  const netPayable = Math.max(0, Math.round((grossPayable - waiverTotal) * 100) / 100);
  paidAmount = Math.max(0, Math.round(paidAmount * 100) / 100);
  const dueAmount = Math.max(0, Math.round((netPayable - paidAmount) * 100) / 100);

  let status: StudentInvoice['status'];
  if (grossPayable > 0 && waiverTotal >= grossPayable && paidAmount <= 0) {
    status = 'Waived';
  } else if (dueAmount <= 0 && (netPayable > 0 || waiverTotal > 0)) {
    status = paidAmount <= 0 && waiverTotal > 0 ? 'Waived' : 'Paid';
  } else if (paidAmount > 0) {
    status = 'Partial';
  } else if (invoice.status === 'Pending Verification') {
    status = 'Pending Verification';
  } else {
    status = 'Unpaid';
  }

  return { grossPayable, waiverTotal, netPayable, paidAmount, dueAmount, status };
}

export async function appendPaymentTransaction(
  db: Db,
  input: {
    invoice: StudentInvoice;
    kind: PaymentTransaction['kind'];
    amount: number;
    method: PaymentLedgerMethod;
    transactionId?: string;
    reason?: string;
    reversesTxId?: string;
    reversesKind?: 'payment' | 'waiver';
    recordedBy: string;
    recordedByRole: string;
    recordedDate?: string;
    khatAllocations?: PaymentKhatAllocation[];
    receiptPrefix?: string;
  }
): Promise<PaymentTransaction> {
  const cleanAmount = Math.max(0, Math.round(Number(input.amount || 0) * 100) / 100);
  const nowIso = new Date().toISOString();
  const recordedDate =
    input.recordedDate && isValidDateString(input.recordedDate)
      ? input.recordedDate
      : getTodayDateBD();

  const prefix =
    input.receiptPrefix ||
    (input.kind === 'waiver' ? 'WAV' : input.kind === 'reversal' ? 'REV' : 'RCP');

  const tx: PaymentTransaction = {
    id: generateLedgerId('ptx'),
    receiptNo: generateReceiptNo(prefix),
    invoiceId: input.invoice.id,
    invoiceNo: input.invoice.invoiceNo,
    studentId: input.invoice.studentId,
    studentName: input.invoice.studentName,
    rollNumber: input.invoice.rollNumber,
    className: input.invoice.className,
    sectionName: input.invoice.sectionName,
    academicYear: input.invoice.academicYear,
    month: input.invoice.month,
    kind: input.kind,
    amount: cleanAmount,
    ...(input.reversesTxId ? { reversesTxId: input.reversesTxId } : {}),
    ...(input.reversesKind ? { reversesKind: input.reversesKind } : {}),
    method: input.method,
    ...(input.transactionId ? { transactionId: input.transactionId } : {}),
    khatAllocations:
      input.khatAllocations && input.khatAllocations.length > 0
        ? input.khatAllocations
        : allocateAmountAcrossKhats(input.invoice, cleanAmount),
    ...(input.reason ? { reason: input.reason.trim().slice(0, 300) } : {}),
    recordedDate,
    recordedBy: input.recordedBy,
    recordedByRole: input.recordedByRole,
    createdAt: nowIso,
  };

  await db.collection<PaymentTransaction>(COLLECTIONS.PAYMENT_TRANSACTIONS).insertOne(tx);
  return tx;
}

export async function syncInvoiceFromLedger(
  db: Db,
  invoiceId: string
): Promise<{ invoice: StudentInvoice; reconciliation: InvoiceReconciliation } | null> {
  const invoicesCol = db.collection<StudentInvoice>(COLLECTIONS.INVOICES);
  const rawInv = await invoicesCol.findOne({ id: invoiceId });
  if (!rawInv) return null;
  const inv = stripId(rawInv as unknown as Record<string, unknown>) as unknown as StudentInvoice;

  const txs = await db
    .collection<PaymentTransaction>(COLLECTIONS.PAYMENT_TRANSACTIONS)
    .find({ invoiceId })
    .sort({ createdAt: 1 })
    .toArray();
  const cleanTxs = txs.map((t) => stripId(t as unknown as Record<string, unknown>) as unknown as PaymentTransaction);

  const reconciliation = reconcileInvoiceFromTransactions(inv, cleanTxs);
  const latestPayment = [...cleanTxs].reverse().find((t) => t.kind === 'payment');

  const updated: StudentInvoice = {
    ...inv,
    grossPayable: reconciliation.grossPayable,
    waiverTotal: reconciliation.waiverTotal,
    totalPayable: reconciliation.netPayable,
    paidAmount: reconciliation.paidAmount,
    status: reconciliation.status,
    ...(latestPayment
      ? {
          paymentDate: latestPayment.recordedDate,
          paymentMethod:
            latestPayment.method === 'Cash' ||
            latestPayment.method === 'bKash' ||
            latestPayment.method === 'Nagad' ||
            latestPayment.method === 'Rocket' ||
            latestPayment.method === 'Bank'
              ? latestPayment.method
              : inv.paymentMethod,
          transactionId: latestPayment.transactionId || inv.transactionId,
        }
      : {}),
  };

  await invoicesCol.updateOne({ id: invoiceId }, { $set: updated });
  return { invoice: updated, reconciliation };
}

export function normalizeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function inferInvoiceDueDate(inv: StudentInvoice): string {
  if (inv.dueDate && isValidDateString(inv.dueDate)) return inv.dueDate;
  if (inv.issuedDate && isValidDateString(inv.issuedDate)) return inv.issuedDate;
  return computeDefaultDueDate(inv.month, 10, inv.paymentDate || getTodayDateBD());
}
