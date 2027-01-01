import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { writeAuditLog } from '@/lib/server/audit-log';
import { ensureSettingsDoc, StoredStudent } from '@/lib/server/erp-repository';
import { resolveDefaultBatchCycle } from '@/lib/academic-helpers';
import { uidSuffix } from '@/lib/server/admission-billing-service';
import {
  allocateInvoiceNoBatch,
  buildInvoiceDedupKey,
  computeDefaultDueDate,
  getTodayDateBD,
  isValidDateString,
} from '@/lib/server/billing-ledger';
import {
  AcademicClass,
  AdmissionFeeItem,
  ClassFeeStructure,
  StudentInvoice,
} from '@/lib/types';

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin.' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Accountant'])) {
    return NextResponse.json(
      { error: 'Only Admin or Accountant may generate student invoices.' },
      { status: 403 }
    );
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      className?: string; // 'ALL' or specific class
      month?: string;
      dueDate?: string;
      useClassStructure?: boolean;
      fallbackAmount?: number;
      selectedFeeHeadIds?: string[];
      customItems?: Array<{ label?: string; amount?: number }>;
    };

    const className = String(body.className || 'ALL').trim();
    const month = String(body.month || '').trim().slice(0, 60);
    if (!month) {
      return NextResponse.json({ error: 'Billing month / label is required.' }, { status: 400 });
    }

    const db = await getDb();
    const filter: Record<string, unknown> = { status: 'Active' };
    if (className !== 'ALL') filter.className = className;

    const [targets, existingInvoices, settings, classes, structures] = await Promise.all([
      db.collection<StoredStudent>(COLLECTIONS.STUDENTS).find(filter).toArray(),
      db.collection<StudentInvoice>(COLLECTIONS.INVOICES).find({}, { projection: { invoiceNo: 1, studentId: 1, month: 1 } }).toArray(),
      ensureSettingsDoc(db),
      db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).find({}).toArray(),
      db.collection<ClassFeeStructure>(COLLECTIONS.CLASS_FEE_STRUCTURES).find({}).toArray(),
    ]);

    const today = getTodayDateBD();
    const customItems: AdmissionFeeItem[] = Array.isArray(body.customItems)
      ? body.customItems
          .filter((i) => i && String(i.label || '').trim() && Number(i.amount) > 0)
          .map((i) => ({ label: String(i.label).trim().slice(0, 80), amount: Math.round(Number(i.amount)) }))
      : [];
    const selectedHeadSet = Array.isArray(body.selectedFeeHeadIds) && body.selectedFeeHeadIds.length > 0
      ? new Set(body.selectedFeeHeadIds.map((x) => String(x)))
      : null;
    const fallbackAmount = Math.max(0, Math.round(Number(body.fallbackAmount || 0)));

    const existingKeys = new Set(
      existingInvoices.map((i) => buildInvoiceDedupKey(i.studentId, String(i.month || '')))
    );

    const pendingSpecs: Array<{
      stu: StoredStudent;
      academicYear: string;
      feeBreakdown: AdmissionFeeItem[];
      grossPayable: number;
      resolvedDueDate: string;
      dedupKey: string;
    }> = [];

    for (const stu of targets) {
      const dedupKey = buildInvoiceDedupKey(stu.id, month);
      if (existingKeys.has(dedupKey)) continue;

      const clsObj = classes.find((c) => c.name === stu.className);
      const academicYear = resolveDefaultBatchCycle(stu.className, settings.instituteRules, clsObj);
      const structure =
        structures.find((s) => s.className === stu.className && s.academicYear === academicYear) ||
        structures.find((s) => s.className === stu.className);

      let feeBreakdown: AdmissionFeeItem[] = [];
      if (customItems.length > 0) {
        feeBreakdown = customItems;
      } else if (body.useClassStructure !== false && structure && structure.items.length > 0) {
        feeBreakdown = structure.items
          .filter((item) => {
            if (item.amount <= 0) return false;
            if (selectedHeadSet) return selectedHeadSet.has(item.feeHeadId);
            return item.frequency === 'monthly';
          })
          .map((item) => ({ label: item.feeHeadName, amount: Math.round(item.amount) }));
      }

      if (feeBreakdown.length === 0 && fallbackAmount > 0) {
        feeBreakdown = [{ label: `Monthly Tuition Fee (${month})`, amount: fallbackAmount }];
      }

      const grossPayable = feeBreakdown.reduce((s, i) => s + i.amount, 0);
      if (grossPayable <= 0) continue;

      const resolvedDueDate =
        body.dueDate && isValidDateString(body.dueDate)
          ? body.dueDate
          : computeDefaultDueDate(month, structure?.dueDayOfMonth || 10, today);

      pendingSpecs.push({
        stu,
        academicYear,
        feeBreakdown,
        grossPayable,
        resolvedDueDate,
        dedupKey,
      });
      existingKeys.add(dedupKey);
    }

    const allocatedInvoiceNos = await allocateInvoiceNoBatch(db, pendingSpecs.length);
    const toInsert: StudentInvoice[] = pendingSpecs.map((spec, idx) => ({
      id: `inv-${uidSuffix()}-${idx}`,
      invoiceNo: allocatedInvoiceNos[idx],
      studentId: spec.stu.id,
      studentName: spec.stu.fullName,
      rollNumber: spec.stu.rollNumber,
      className: spec.stu.className,
      sectionName: spec.stu.sectionName,
      month,
      academicYear: spec.academicYear,
      feeCategory: 'Tuition',
      feeBreakdown: spec.feeBreakdown,
      grossPayable: spec.grossPayable,
      waiverTotal: 0,
      totalPayable: spec.grossPayable,
      paidAmount: 0,
      status: 'Unpaid',
      issuedDate: today,
      dueDate: spec.resolvedDueDate,
      invoiceDedupKey: spec.dedupKey,
    }));

    let insertedDocs: StudentInvoice[] = toInsert;
    if (toInsert.length > 0) {
      try {
        await db.collection<StudentInvoice>(COLLECTIONS.INVOICES).insertMany(toInsert, { ordered: false });
      } catch (insertErr: unknown) {
        const errObj = insertErr as { code?: number; writeErrors?: Array<{ index?: number; code?: number }> };
        if (errObj?.code === 11000 || Array.isArray(errObj?.writeErrors)) {
          const dupIndexes = new Set(
            (errObj.writeErrors || [])
              .filter((we) => we.code === 11000 && typeof we.index === 'number')
              .map((we) => we.index as number)
          );
          if (dupIndexes.size === 0 && errObj.code !== 11000) {
            throw insertErr;
          }
          insertedDocs = toInsert.filter((_, idx) => !dupIndexes.has(idx));
        } else {
          throw insertErr;
        }
      }

      if (insertedDocs.length > 0) {
        await writeAuditLog(db, {
          req,
          session,
          action: 'billing.bulk_invoices_generated',
          targetType: 'invoice_batch',
          targetId: month,
          summary: `Generated ${insertedDocs.length} itemized invoice(s) for ${className} · ${month}`,
          metadata: {
            className,
            month,
            count: insertedDocs.length,
            totalValue: insertedDocs.reduce((s, i) => s + i.totalPayable, 0),
          },
        });
        await bumpSyncVersion(db, 'invoices');
      }
    }

    return NextResponse.json({
      ok: true,
      createdCount: insertedDocs.length,
      skippedCount: Math.max(0, targets.length - insertedDocs.length),
      invoices: insertedDocs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate itemized invoices.' },
      { status: 500 }
    );
  }
}
