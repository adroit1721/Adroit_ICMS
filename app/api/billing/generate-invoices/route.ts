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
import { getNextInvoiceNoFromList, uidSuffix } from '@/lib/server/admission-billing-service';
import { computeDefaultDueDate, getTodayDateBD, isValidDateString } from '@/lib/server/billing-ledger';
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
      existingInvoices.map((i) => `${i.studentId}::${String(i.month || '').toLowerCase()}`)
    );

    const toInsert: StudentInvoice[] = [];
    for (const stu of targets) {
      const dedupKey = `${stu.id}::${month.toLowerCase()}`;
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

      toInsert.push({
        id: `inv-${uidSuffix()}-${toInsert.length}`,
        invoiceNo: getNextInvoiceNoFromList(existingInvoices, toInsert.length),
        studentId: stu.id,
        studentName: stu.fullName,
        rollNumber: stu.rollNumber,
        className: stu.className,
        sectionName: stu.sectionName,
        month,
        academicYear,
        feeCategory: 'Tuition',
        feeBreakdown,
        grossPayable,
        waiverTotal: 0,
        totalPayable: grossPayable,
        paidAmount: 0,
        status: 'Unpaid',
        issuedDate: today,
        dueDate: resolvedDueDate,
      });
      existingKeys.add(dedupKey);
    }

    if (toInsert.length > 0) {
      await db.collection<StudentInvoice>(COLLECTIONS.INVOICES).insertMany(toInsert);
      await writeAuditLog(db, {
        req,
        session,
        action: 'billing.bulk_invoices_generated',
        targetType: 'invoice_batch',
        targetId: month,
        summary: `Generated ${toInsert.length} itemized invoice(s) for ${className} · ${month}`,
        metadata: {
          className,
          month,
          count: toInsert.length,
          totalValue: toInsert.reduce((s, i) => s + i.totalPayable, 0),
        },
      });
      await bumpSyncVersion(db, 'invoices');
    }

    return NextResponse.json({
      ok: true,
      createdCount: toInsert.length,
      skippedCount: Math.max(0, targets.length - toInsert.length),
      invoices: toInsert,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate itemized invoices.' },
      { status: 500 }
    );
  }
}
