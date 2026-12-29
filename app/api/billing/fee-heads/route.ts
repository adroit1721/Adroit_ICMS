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
import { FeeHead, FeeHeadFrequency } from '@/lib/types';

const ALLOWED_FREQUENCIES = new Set<FeeHeadFrequency>(['monthly', 'annual', 'one_time', 'exam']);

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager', 'Accountant'])) {
    return NextResponse.json({ error: 'Administrative authorization required.' }, { status: 403 });
  }
  try {
    const db = await getDb();
    const heads = await ensureDefaultFeeHeads(db);
    return NextResponse.json({ ok: true, feeHeads: heads });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load fee heads.' },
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
      { error: 'Only Admin or Accountant may configure fee heads (Khats).' },
      { status: 403 }
    );
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      action?: string;
      id?: string;
      code?: string;
      name?: string;
      banglaName?: string;
      frequency?: string;
      defaultAmount?: number;
      isActive?: boolean;
      order?: number;
      description?: string;
    };

    const db = await getDb();
    await ensureDefaultFeeHeads(db);
    const col = db.collection<FeeHead>(COLLECTIONS.FEE_HEADS);

    if (body.action === 'toggle') {
      const id = String(body.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Fee head ID required.' }, { status: 400 });
      const existing = await col.findOne({ id });
      if (!existing) return NextResponse.json({ error: 'Fee head not found.' }, { status: 404 });
      const nextActive = typeof body.isActive === 'boolean' ? body.isActive : !existing.isActive;
      await col.updateOne(
        { id },
        { $set: { isActive: nextActive, updatedAt: new Date().toISOString() } }
      );
      await writeAuditLog(db, {
        req,
        session,
        action: 'billing.fee_head_toggle',
        targetType: 'fee_head',
        targetId: id,
        summary: `${nextActive ? 'Activated' : 'Disabled'} fee head "${existing.name}" (${existing.code})`,
      });
      await bumpSyncVersion(db, 'billing');
      const heads = await ensureDefaultFeeHeads(db);
      return NextResponse.json({ ok: true, feeHeads: heads });
    }

    const name = String(body.name || '').trim().slice(0, 80);
    const code = String(body.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '')
      .slice(0, 20);
    const frequency = ALLOWED_FREQUENCIES.has(body.frequency as FeeHeadFrequency)
      ? (body.frequency as FeeHeadFrequency)
      : 'monthly';
    const defaultAmount = Number(body.defaultAmount ?? 0);

    if (!name || !code) {
      return NextResponse.json({ error: 'Both Khat code and name are required.' }, { status: 400 });
    }
    if (!Number.isFinite(defaultAmount) || defaultAmount < 0 || defaultAmount > 1000000) {
      return NextResponse.json({ error: 'Default amount must be between 0 and 1,000,000 BDT.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : '';

    if (id) {
      const existing = await col.findOne({ id });
      if (!existing) return NextResponse.json({ error: 'Fee head not found.' }, { status: 404 });
      const dupCode = await col.findOne({ code, id: { $ne: id } });
      if (dupCode) {
        return NextResponse.json({ error: `Fee head code "${code}" is already in use.` }, { status: 409 });
      }
      const patch: Partial<FeeHead> = {
        code,
        name,
        banglaName: String(body.banglaName || '').trim().slice(0, 100) || undefined,
        frequency,
        defaultAmount: Math.round(defaultAmount),
        isActive: body.isActive !== false,
        order: Number.isFinite(Number(body.order)) ? Math.max(0, Math.round(Number(body.order))) : existing.order,
        description: String(body.description || '').trim().slice(0, 220) || undefined,
        updatedAt: now,
      };
      await col.updateOne({ id }, { $set: patch });
      await writeAuditLog(db, {
        req,
        session,
        action: 'billing.fee_head_update',
        targetType: 'fee_head',
        targetId: id,
        summary: `Updated fee head "${name}" (${code}) · Default ৳${Math.round(defaultAmount)}`,
      });
    } else {
      const dupCode = await col.findOne({ code });
      if (dupCode) {
        return NextResponse.json({ error: `Fee head code "${code}" already exists.` }, { status: 409 });
      }
      const allCount = await col.countDocuments();
      const created: FeeHead = {
        id: generateLedgerId('khat'),
        code,
        name,
        ...(body.banglaName ? { banglaName: String(body.banglaName).trim().slice(0, 100) } : {}),
        frequency,
        defaultAmount: Math.round(defaultAmount),
        isActive: body.isActive !== false,
        order: Number.isFinite(Number(body.order)) ? Math.max(0, Math.round(Number(body.order))) : allCount + 1,
        ...(body.description ? { description: String(body.description).trim().slice(0, 220) } : {}),
        createdAt: now,
        updatedAt: now,
      };
      await col.insertOne(created);
      await writeAuditLog(db, {
        req,
        session,
        action: 'billing.fee_head_create',
        targetType: 'fee_head',
        targetId: created.id,
        summary: `Created fee head "${name}" (${code}) · Default ৳${created.defaultAmount}`,
      });
    }

    await bumpSyncVersion(db, 'billing');
    const updatedRows = await col.find({}).sort({ order: 1, name: 1 }).toArray();
    return NextResponse.json({
      ok: true,
      feeHeads: updatedRows.map((r) => stripId(r as unknown as Record<string, unknown>)),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save fee head.' },
      { status: 500 }
    );
  }
}
