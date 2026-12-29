import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  appendPaymentTransaction,
  getTodayDateBD,
  isValidDateString,
  reconcileInvoiceFromTransactions,
  stripId,
  syncInvoiceFromLedger,
} from '@/lib/server/billing-ledger';
import { PaymentLedgerMethod, PaymentTransaction, StudentInvoice } from '@/lib/types';

const COLLECT_METHODS = new Set<PaymentLedgerMethod>([
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'Bank',
]);

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const invoiceId = (sp.get('invoiceId') || '').trim();
  const studentId = (sp.get('studentId') || '').trim();
  const fromDate = (sp.get('fromDate') || '').trim();
  const toDate = (sp.get('toDate') || '').trim();

  const isBackoffice = hasAdminRole(session, ['Admin', 'Institute Manager', 'Accountant']);
  const isSelfStudent = session.portal === 'student' && studentId && session.userId === studentId;

  if (!isBackoffice && !isSelfStudent) {
    // Allow student fetching transactions for their own invoiceId
    if (session.portal === 'student' && invoiceId) {
      const db = await getDb();
      const inv = await db.collection<StudentInvoice>(COLLECTIONS.INVOICES).findOne({ id: invoiceId });
      if (!inv || inv.studentId !== session.userId) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }
    } else {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
  }

  try {
    const db = await getDb();
    const filter: Record<string, unknown> = {};
    if (invoiceId) filter.invoiceId = invoiceId;
    if (studentId) filter.studentId = studentId;
    if (fromDate && isValidDateString(fromDate) && toDate && isValidDateString(toDate)) {
      filter.recordedDate = { $gte: fromDate, $lte: toDate };
    } else if (fromDate && isValidDateString(fromDate)) {
      filter.recordedDate = { $gte: fromDate };
    } else if (toDate && isValidDateString(toDate)) {
      filter.recordedDate = { $lte: toDate };
    }

    const rows = await db
      .collection<PaymentTransaction>(COLLECTIONS.PAYMENT_TRANSACTIONS)
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray();

    const cleanRows = rows.map(
      (r) => stripId(r as unknown as Record<string, unknown>) as unknown as PaymentTransaction
    );

    const reversedIds = new Set(
      cleanRows
        .filter((t) => t.kind === 'reversal' && t.reversesTxId)
        .map((t) => t.reversesTxId as string)
    );

    return NextResponse.json({
      ok: true,
      transactions: cleanRows.map((t) => ({
        ...t,
        isReversed: reversedIds.has(t.id),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load payment transactions.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin.' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Accountant'])) {
    return NextResponse.json(
      { error: 'Only Admin or Accountant may record payments or waivers.' },
      { status: 403 }
    );
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      action?: 'collect' | 'waive' | 'reverse';
      invoiceId?: string;
      amount?: number;
      method?: string;
      transactionId?: string;
      reason?: string;
      recordedDate?: string;
      targetTxId?: string;
    };

    const action = body.action;
    if (action !== 'collect' && action !== 'waive' && action !== 'reverse') {
      return NextResponse.json({ error: 'Valid action (collect, waive, or reverse) required.' }, { status: 400 });
    }

    const db = await getDb();
    const invoicesCol = db.collection<StudentInvoice>(COLLECTIONS.INVOICES);
    const txCol = db.collection<PaymentTransaction>(COLLECTIONS.PAYMENT_TRANSACTIONS);

    // STRICT SEPARATION OF DUTIES: Only Super Admin may reverse a posted ledger entry
    if (action === 'reverse') {
      if (session?.role !== 'Admin') {
        return NextResponse.json(
          { error: 'Only Admin may reverse a posted payment or waiver transaction.' },
          { status: 403 }
        );
      }
      const targetTxId = String(body.targetTxId || '').trim();
      const reason = String(body.reason || '').trim();
      if (!targetTxId || reason.length < 5) {
        return NextResponse.json(
          { error: 'Target transaction ID and a clear reason (at least 5 characters) are required.' },
          { status: 400 }
        );
      }
      const rawTarget = await txCol.findOne({ id: targetTxId });
      if (!rawTarget) {
        return NextResponse.json({ error: 'Transaction not found.' }, { status: 404 });
      }
      const targetTx = stripId(rawTarget as unknown as Record<string, unknown>) as unknown as PaymentTransaction;
      if (targetTx.kind === 'reversal') {
        return NextResponse.json({ error: 'Cannot reverse a reversal entry.' }, { status: 400 });
      }
      const alreadyReversed = await txCol.findOne({ kind: 'reversal', reversesTxId: targetTxId });
      if (alreadyReversed) {
        return NextResponse.json({ error: 'This transaction has already been reversed.' }, { status: 409 });
      }
      const rawInv = await invoicesCol.findOne({ id: targetTx.invoiceId });
      if (!rawInv) {
        return NextResponse.json({ error: 'Associated invoice not found.' }, { status: 404 });
      }
      const inv = stripId(rawInv as unknown as Record<string, unknown>) as unknown as StudentInvoice;

      const reversalTx = await appendPaymentTransaction(db, {
        invoice: inv,
        kind: 'reversal',
        amount: targetTx.amount,
        method: 'Reversal',
        reversesTxId: targetTx.id,
        reversesKind: targetTx.kind,
        reason,
        khatAllocations: targetTx.khatAllocations,
        recordedBy: session.username,
        recordedByRole: session.role,
        recordedDate: getTodayDateBD(),
      });

      const synced = await syncInvoiceFromLedger(db, inv.id);
      await writeAuditLog(db, {
        req,
        session,
        action: 'billing.transaction_reversed',
        targetType: 'payment_transaction',
        targetId: targetTx.id,
        summary: `Reversed ${targetTx.kind} ${targetTx.receiptNo} (৳${targetTx.amount}) on ${inv.invoiceNo}: ${reason}`,
        metadata: {
          reversalReceiptNo: reversalTx.receiptNo,
          reversesTxId: targetTx.id,
          amount: targetTx.amount,
          invoiceNo: inv.invoiceNo,
        },
      });
      await bumpSyncVersion(db, 'invoices');
      await bumpSyncVersion(db, 'billing');

      return NextResponse.json({
        ok: true,
        transaction: reversalTx,
        invoice: synced?.invoice || inv,
      });
    }

    const invoiceId = String(body.invoiceId || '').trim();
    const amount = Number(body.amount ?? 0);
    if (!invoiceId || !Number.isFinite(amount) || amount <= 0 || amount > 5000000) {
      return NextResponse.json({ error: 'Valid invoice ID and positive amount required.' }, { status: 400 });
    }

    const rawInv = await invoicesCol.findOne({ id: invoiceId });
    if (!rawInv) {
      return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 });
    }
    const inv = stripId(rawInv as unknown as Record<string, unknown>) as unknown as StudentInvoice;

    // Seed baseline ledger balance check for legacy invoices that were paid before payment_transactions existed
    const existingTxsRaw = await txCol.find({ invoiceId }).sort({ createdAt: 1 }).toArray();
    const existingTxs = existingTxsRaw.map(
      (t) => stripId(t as unknown as Record<string, unknown>) as unknown as PaymentTransaction
    );

    const recon =
      existingTxs.length > 0
        ? reconcileInvoiceFromTransactions(inv, existingTxs)
        : {
            grossPayable:
              typeof inv.grossPayable === 'number'
                ? inv.grossPayable
                : Number(inv.totalPayable || 0) + Number(inv.waiverTotal || 0),
            waiverTotal: Number(inv.waiverTotal || 0),
            netPayable: Number(inv.totalPayable || 0),
            paidAmount: Number(inv.paidAmount || 0),
            dueAmount: Math.max(0, Number(inv.totalPayable || 0) - Number(inv.paidAmount || 0)),
            status: inv.status,
          };

    // If legacy invoice already had paidAmount without transaction history, backfill one opening entry so totals stay exact
    if (existingTxs.length === 0 && Number(inv.paidAmount || 0) > 0) {
      await appendPaymentTransaction(db, {
        invoice: inv,
        kind: 'payment',
        amount: Number(inv.paidAmount || 0),
        method: inv.paymentMethod || 'Cash',
        transactionId: inv.transactionId || `LEGACY-${inv.invoiceNo}`,
        reason: 'Opening balance migrated from prior invoice record',
        recordedBy: inv.verifiedBy || 'System',
        recordedByRole: 'System',
        recordedDate: inv.paymentDate && isValidDateString(inv.paymentDate) ? inv.paymentDate : getTodayDateBD(),
      });
    }

    if (amount > recon.dueAmount + 0.01) {
      return NextResponse.json(
        { error: `Amount (৳${amount}) exceeds current balance due (৳${recon.dueAmount}).` },
        { status: 400 }
      );
    }

    if (action === 'waive') {
      const reason = String(body.reason || '').trim();
      if (reason.length < 3) {
        return NextResponse.json(
          { error: 'Please provide a brief waiver / concession reason.' },
          { status: 400 }
        );
      }

      const waiverTx = await appendPaymentTransaction(db, {
        invoice: inv,
        kind: 'waiver',
        amount,
        method: 'Waiver',
        reason,
        recordedBy: session?.username || 'Admin',
        recordedByRole: session?.role || 'Admin',
        recordedDate: body.recordedDate,
      });

      const synced = await syncInvoiceFromLedger(db, invoiceId);
      await writeAuditLog(db, {
        req,
        session,
        action: 'billing.fee_waiver_applied',
        targetType: 'invoice',
        targetId: invoiceId,
        summary: `Applied ৳${amount} waiver on ${inv.invoiceNo} (${inv.studentName}): ${reason}`,
        metadata: { receiptNo: waiverTx.receiptNo, amount, reason },
      });
      await bumpSyncVersion(db, 'invoices');
      await bumpSyncVersion(db, 'billing');

      return NextResponse.json({
        ok: true,
        transaction: waiverTx,
        invoice: synced?.invoice || inv,
      });
    }

    // Collect full or partial payment
    const method: PaymentLedgerMethod = COLLECT_METHODS.has(body.method as PaymentLedgerMethod)
      ? (body.method as PaymentLedgerMethod)
      : 'Cash';
    const rawTrxId = String(body.transactionId || '').trim().slice(0, 80);

    if (method !== 'Cash' && rawTrxId) {
      const escaped = rawTrxId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupTx = await txCol.findOne({
        kind: 'payment',
        transactionId: { $regex: `^${escaped}$`, $options: 'i' },
      });
      if (dupTx) {
        return NextResponse.json(
          { error: `Transaction ID "${rawTrxId}" has already been recorded on receipt ${dupTx.receiptNo}.` },
          { status: 409 }
        );
      }
    }

    const paymentTx = await appendPaymentTransaction(db, {
      invoice: inv,
      kind: 'payment',
      amount,
      method,
      transactionId: rawTrxId || `${method.toUpperCase()}-${Date.now().toString().slice(-6)}`,
      reason: String(body.reason || '').trim() || undefined,
      recordedBy: session?.username || 'Admin',
      recordedByRole: session?.role || 'Admin',
      recordedDate: body.recordedDate,
    });

    const synced = await syncInvoiceFromLedger(db, invoiceId);
    await writeAuditLog(db, {
      req,
      session,
      action: 'billing.payment_collected',
      targetType: 'invoice',
      targetId: invoiceId,
      summary: `Collected ৳${amount} (${method}) on ${inv.invoiceNo} (${inv.studentName}) · Receipt ${paymentTx.receiptNo}`,
      metadata: {
        receiptNo: paymentTx.receiptNo,
        amount,
        method,
        transactionId: paymentTx.transactionId,
        invoiceStatus: synced?.invoice.status,
      },
    });
    await bumpSyncVersion(db, 'invoices');
    await bumpSyncVersion(db, 'billing');

    return NextResponse.json({
      ok: true,
      transaction: paymentTx,
      invoice: synced?.invoice || inv,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to process ledger transaction.' },
      { status: 500 }
    );
  }
}
