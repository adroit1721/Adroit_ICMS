import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest, hasAdminRole } from '@/lib/server/security';
import {
  getMonthStartDateBD,
  getTodayDateBD,
  isValidDateString,
  normalizeCsvCell,
  stripId,
} from '@/lib/server/billing-ledger';
import { PaymentTransaction } from '@/lib/types';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager', 'Accountant'])) {
    return NextResponse.json({ error: 'Administrative authorization required.' }, { status: 403 });
  }

  try {
    const sp = req.nextUrl.searchParams;
    const today = getTodayDateBD();
    const fromDateRaw = (sp.get('fromDate') || '').trim();
    const toDateRaw = (sp.get('toDate') || '').trim();
    const fromDate = isValidDateString(fromDateRaw) ? fromDateRaw : getMonthStartDateBD();
    const toDate = isValidDateString(toDateRaw) ? toDateRaw : today;
    const methodFilter = (sp.get('method') || 'ALL').trim();
    const format = (sp.get('format') || 'json').toLowerCase();

    const db = await getDb();
    const filter: Record<string, unknown> = {
      recordedDate: { $gte: fromDate, $lte: toDate },
    };
    if (methodFilter && methodFilter !== 'ALL') {
      filter.method = methodFilter;
    }

    const rows = await db
      .collection<PaymentTransaction>(COLLECTIONS.PAYMENT_TRANSACTIONS)
      .find(filter)
      .sort({ recordedDate: -1, createdAt: -1 })
      .toArray();

    const cleanRows = rows.map(
      (r) => stripId(r as unknown as Record<string, unknown>) as unknown as PaymentTransaction
    );

    const reversedSet = new Set(
      cleanRows
        .filter((t) => t.kind === 'reversal' && t.reversesTxId)
        .map((t) => t.reversesTxId as string)
    );

    let grossCollected = 0;
    let totalReversals = 0;
    let totalWaivers = 0;
    const byMethod: Record<string, number> = {
      Cash: 0,
      Bank: 0,
      bKash: 0,
      Nagad: 0,
      Rocket: 0,
    };
    const byKhatMap = new Map<string, { label: string; collected: number; waived: number; reversed: number }>();

    for (const tx of cleanRows) {
      const amt = Number(tx.amount || 0);
      if (tx.kind === 'payment') {
        grossCollected += amt;
        byMethod[tx.method] = (byMethod[tx.method] || 0) + amt;
        for (const alloc of tx.khatAllocations || []) {
          const cur = byKhatMap.get(alloc.label) || {
            label: alloc.label,
            collected: 0,
            waived: 0,
            reversed: 0,
          };
          cur.collected += Number(alloc.amount || 0);
          byKhatMap.set(alloc.label, cur);
        }
      } else if (tx.kind === 'waiver') {
        totalWaivers += amt;
        for (const alloc of tx.khatAllocations || []) {
          const cur = byKhatMap.get(alloc.label) || {
            label: alloc.label,
            collected: 0,
            waived: 0,
            reversed: 0,
          };
          cur.waived += Number(alloc.amount || 0);
          byKhatMap.set(alloc.label, cur);
        }
      } else if (tx.kind === 'reversal') {
        if (tx.reversesKind === 'waiver') {
          totalWaivers -= amt;
        } else {
          totalReversals += amt;
          for (const alloc of tx.khatAllocations || []) {
            const cur = byKhatMap.get(alloc.label) || {
              label: alloc.label,
              collected: 0,
              waived: 0,
              reversed: 0,
            };
            cur.reversed += Number(alloc.amount || 0);
            byKhatMap.set(alloc.label, cur);
          }
        }
      }
    }

    const netCollected = Math.max(0, Math.round((grossCollected - totalReversals) * 100) / 100);
    const byKhat = Array.from(byKhatMap.values())
      .map((k) => ({ ...k, netCollected: Math.max(0, k.collected - k.reversed) }))
      .sort((a, b) => b.netCollected - a.netCollected);

    if (format === 'csv') {
      const headers = [
        'Date',
        'Receipt No',
        'Invoice No',
        'Student',
        'Class',
        'Roll',
        'Type',
        'Method',
        'TrxID',
        'Amount (BDT)',
        'Khats',
        'Recorded By',
        'Reason',
      ];
      const csvLines = [headers.map(normalizeCsvCell).join(',')];
      for (const tx of cleanRows) {
        const khatsText = (tx.khatAllocations || [])
          .map((a) => `${a.label}: ${a.amount}`)
          .join(' | ');
        const signedAmt =
          tx.kind === 'reversal' ? -Math.abs(tx.amount) : tx.amount;
        csvLines.push(
          [
            tx.recordedDate,
            tx.receiptNo,
            tx.invoiceNo,
            tx.studentName,
            tx.className,
            tx.rollNumber,
            tx.kind,
            tx.method,
            tx.transactionId || '',
            signedAmt,
            khatsText,
            tx.recordedBy,
            tx.reason || '',
          ]
            .map(normalizeCsvCell)
            .join(',')
        );
      }
      return new NextResponse(csvLines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="cashbook-${fromDate}-to-${toDate}.csv"`,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      fromDate,
      toDate,
      summary: {
        grossCollected: Math.round(grossCollected),
        totalReversals: Math.round(totalReversals),
        netCollected: Math.round(netCollected),
        totalWaivers: Math.max(0, Math.round(totalWaivers)),
        cashInHand: Math.round(byMethod.Cash || 0),
        bankTotal: Math.round(byMethod.Bank || 0),
        mfsTotal: Math.round((byMethod.bKash || 0) + (byMethod.Nagad || 0) + (byMethod.Rocket || 0)),
        byMethod,
        transactionCount: cleanRows.length,
      },
      byKhat,
      transactions: cleanRows.map((t) => ({
        ...t,
        isReversed: reversedSet.has(t.id),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate cashbook report.' },
      { status: 500 }
    );
  }
}
