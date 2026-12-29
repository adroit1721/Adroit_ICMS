import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { writeAuditLog } from '@/lib/server/audit-log';
import { ensureDefaultFeeHeads, generateLedgerId, stripId } from '@/lib/server/billing-ledger';
import { ClassFeeStructure, ClassFeeStructureItem, FeeHeadFrequency } from '@/lib/types';

const ALLOWED_FREQUENCIES = new Set<FeeHeadFrequency>(['monthly', 'annual', 'one_time', 'exam']);

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager', 'Accountant'])) {
    return NextResponse.json({ error: 'Administrative authorization required.' }, { status: 403 });
  }

  try {
    const db = await getDb();
    const className = (req.nextUrl.searchParams.get('className') || '').trim();
    const academicYear = (req.nextUrl.searchParams.get('academicYear') || '').trim();
    const filter: Record<string, string> = {};
    if (className) filter.className = className;
    if (academicYear) filter.academicYear = academicYear;

    const [feeHeads, rows] = await Promise.all([
      ensureDefaultFeeHeads(db),
      db
        .collection<ClassFeeStructure>(COLLECTIONS.CLASS_FEE_STRUCTURES)
        .find(filter)
        .sort({ className: 1, academicYear: -1 })
        .toArray(),
    ]);

    return NextResponse.json({
      ok: true,
      feeHeads,
      structures: rows.map((r) => stripId(r as unknown as Record<string, unknown>)),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load fee structures.' },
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
      { error: 'Only Admin or Accountant may update class fee structures.' },
      { status: 403 }
    );
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      className?: string;
      academicYear?: string;
      items?: Array<{
        feeHeadId?: string;
        feeHeadCode?: string;
        feeHeadName?: string;
        amount?: number;
        frequency?: string;
      }>;
      dueDayOfMonth?: number;
      lateFeeAmount?: number;
    };

    const className = String(body.className || '').trim().slice(0, 60);
    const academicYear = String(body.academicYear || String(new Date().getFullYear()))
      .trim()
      .slice(0, 20);
    if (!className) {
      return NextResponse.json({ error: 'Class name is required.' }, { status: 400 });
    }

    const db = await getDb();
    const feeHeads = await ensureDefaultFeeHeads(db);
    const headMap = new Map(feeHeads.map((h) => [h.id, h]));

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items: ClassFeeStructureItem[] = [];
    const seenHeadIds = new Set<string>();

    for (const item of rawItems) {
      const feeHeadId = String(item.feeHeadId || '').trim();
      const head = headMap.get(feeHeadId);
      const amount = Number(item.amount ?? 0);
      if (!head || !Number.isFinite(amount) || amount < 0 || amount > 1000000) continue;
      if (seenHeadIds.has(feeHeadId)) continue;
      seenHeadIds.add(feeHeadId);
      items.push({
        feeHeadId: head.id,
        feeHeadCode: head.code,
        feeHeadName: head.name,
        amount: Math.round(amount),
        frequency: ALLOWED_FREQUENCIES.has(item.frequency as FeeHeadFrequency)
          ? (item.frequency as FeeHeadFrequency)
          : head.frequency,
      });
    }

    const dueDayOfMonth = Math.max(1, Math.min(28, Math.round(Number(body.dueDayOfMonth || 10))));
    const lateFeeAmount = Math.max(0, Math.min(50000, Math.round(Number(body.lateFeeAmount || 0))));
    const now = new Date().toISOString();

    const col = db.collection<ClassFeeStructure>(COLLECTIONS.CLASS_FEE_STRUCTURES);
    const existing = await col.findOne({ className, academicYear });
    const doc: ClassFeeStructure = {
      id: existing?.id || generateLedgerId('cfs'),
      className,
      academicYear,
      items,
      dueDayOfMonth,
      lateFeeAmount,
      updatedAt: now,
      updatedBy: session?.username || 'Admin',
    };

    await col.updateOne({ className, academicYear }, { $set: doc }, { upsert: true });
    await writeAuditLog(db, {
      req,
      session,
      action: 'billing.fee_structure_save',
      targetType: 'class_fee_structure',
      targetId: doc.id,
      summary: `Saved fee structure for ${className} (${academicYear}) · ${items.length} Khat(s)`,
      metadata: {
        className,
        academicYear,
        itemCount: items.length,
        monthlyTotal: items.filter((i) => i.frequency === 'monthly').reduce((s, i) => s + i.amount, 0),
      },
    });
    await bumpSyncVersion(db, 'billing');

    return NextResponse.json({ ok: true, structure: doc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save class fee structure.' },
      { status: 500 }
    );
  }
}
