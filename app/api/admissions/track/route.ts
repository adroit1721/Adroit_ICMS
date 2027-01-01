import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { stripMongoDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  computeAdmissionVerifyToken,
  sanitizeMongoInput,
  verifyAdmissionVerifyToken,
} from '@/lib/server/security';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { normalizeDobToIso } from '@/lib/server/admission-billing-service';
import { normalizeCycleKey } from '@/lib/academic-helpers';
import { normalizeBdMobileInput } from '@/lib/student-schema';
import { AdmissionApplication, StudentInvoice } from '@/lib/types';

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }
  const rl = await checkRateLimitDistributed(`adm-track:${getClientIp(req)}`, 20, 10 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSeconds);
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      applicationCode?: string;
      phone?: string;
      dateOfBirth?: string;
      targetAcademicYear?: string;
      grade?: string;
      verifyToken?: string;
      lookupMode?: 'track' | 'admit-card';
    };

    const applicationCode = String(body.applicationCode || '').trim().toUpperCase();
    const lookupMode = body.lookupMode === 'admit-card' ? 'admit-card' : 'track';
    const phoneInput = body.phone ? normalizeBdMobileInput(String(body.phone)) : '';
    const dobInput = normalizeDobToIso(body.dateOfBirth);
    const targetYearFilter = String(body.targetAcademicYear || '').trim();
    const gradeFilter = String(body.grade || '').trim();
    const verifyTokenInput = String(body.verifyToken || '').trim();

    if (!applicationCode) {
      return NextResponse.json(
        { error: 'Application ID / Code (e.g. APP-8901) is required.' },
        { status: 400 }
      );
    }

    if (!phoneInput && !dobInput && !verifyTokenInput) {
      return NextResponse.json(
        { error: 'Application ID and Guardian Mobile OR Date of Birth are required.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const rawApp = await db
      .collection<AdmissionApplication>(COLLECTIONS.ADMISSIONS)
      .findOne({ applicationCode });

    if (!rawApp) {
      return NextResponse.json(
        { error: `No application found with code "${applicationCode}".` },
        { status: 404 }
      );
    }

    const app = stripMongoDoc(
      rawApp as unknown as Record<string, unknown>
    ) as unknown as AdmissionApplication;

    if (targetYearFilter && targetYearFilter !== 'ALL' && app.targetAcademicYear) {
      if (normalizeCycleKey(app.targetAcademicYear) !== normalizeCycleKey(targetYearFilter)) {
        return NextResponse.json(
          {
            error: `Application "${applicationCode}" belongs to session ${app.targetAcademicYear}, not ${targetYearFilter}.`,
          },
          { status: 404 }
        );
      }
    }
    if (gradeFilter && gradeFilter !== 'ALL' && app.grade) {
      if (app.grade.trim().toLowerCase() !== gradeFilter.toLowerCase()) {
        return NextResponse.json(
          {
            error: `Application "${applicationCode}" is registered for ${app.grade}, not ${gradeFilter}.`,
          },
          { status: 404 }
        );
      }
    }

    const appPhones = [app.phone, app.fatherPhone, app.motherPhone, app.guardianPhone]
      .filter(Boolean)
      .map((x) => normalizeBdMobileInput(String(x)));
    const appDob = normalizeDobToIso(app.dateOfBirth);

    const qrTokenOk = Boolean(
      verifyTokenInput &&
        (verifyAdmissionVerifyToken(app.id, app.applicationCode, verifyTokenInput) ||
          (app.qrToken && app.qrToken.toLowerCase() === verifyTokenInput.toLowerCase()))
    );

    if (!qrTokenOk) {
      const phoneOk = Boolean(phoneInput && appPhones.includes(phoneInput));
      const dobOk = Boolean(dobInput && appDob && appDob === dobInput);
      if (!phoneOk && !dobOk) {
        return NextResponse.json(
          { error: 'Verification failed. Mobile number or Date of Birth does not match.' },
          { status: 403 }
        );
      }
    }

    let invoice: StudentInvoice | null = null;
    const invId = app.paymentSummary?.invoiceId;
    if (invId) {
      const rawInv = await db.collection<StudentInvoice>(COLLECTIONS.INVOICES).findOne({ id: invId });
      if (rawInv) {
        invoice = stripMongoDoc(
          rawInv as unknown as Record<string, unknown>
        ) as unknown as StudentInvoice;
      }
    } else {
      const rawInv = await db
        .collection<StudentInvoice>(COLLECTIONS.INVOICES)
        .findOne({ applicationId: app.id });
      if (rawInv) {
        invoice = stripMongoDoc(
          rawInv as unknown as Record<string, unknown>
        ) as unknown as StudentInvoice;
      }
    }

    const feeAmount =
      typeof app.paymentSummary?.feeAmount === 'number'
        ? app.paymentSummary.feeAmount
        : invoice?.totalPayable ?? 0;
    const effectivePaymentStatus =
      invoice?.status === 'Paid'
        ? 'Paid'
        : app.paymentSummary?.paymentStatus || (feeAmount <= 0 ? 'Not Required' : 'Pending Verification');
    const isPaid =
      feeAmount <= 0 ||
      effectivePaymentStatus === 'Paid' ||
      effectivePaymentStatus === 'Not Required' ||
      app.paymentSummary?.paymentChannel === 'Waived';

    const admitCardEligible = Boolean(
      app.applicationType !== 're-admission' && isPaid && (app.admitCardIssued || app.testRollNumber)
    );

    const paymentBlockedReason = !isPaid
      ? `Admission fee (৳${feeAmount.toLocaleString()}) is still ${effectivePaymentStatus}. Please complete ${
          app.paymentSummary?.paymentChannel === 'Cash'
            ? 'cash payment at the school office counter'
            : 'fee verification'
        } using your Payment Slip to unlock your Admit Card.`
      : app.applicationType === 're-admission'
      ? 'Re-admission applicants do not require an admission test Admit Card.'
      : !app.admitCardIssued && !app.testRollNumber
      ? 'Payment is verified, but the Admit Card / Exam Schedule has not been published for this class yet.'
      : undefined;

    if (lookupMode === 'admit-card' && !isPaid) {
      // Return only safe non-PII payment/application summary when unpaid
      return NextResponse.json({
        ok: true,
        admitCardEligible: false,
        paymentBlockedReason,
        application: {
          id: app.id,
          applicationCode: app.applicationCode,
          applicationType: app.applicationType,
          applicantName: app.applicantName,
          grade: app.grade,
          group: app.group,
          appliedTime: app.appliedTime,
          targetAcademicYear: app.targetAcademicYear,
          status: app.status,
          paymentSummary: {
            ...app.paymentSummary,
            feeAmount,
            paymentStatus: effectivePaymentStatus,
          },
        },
        invoice,
      });
    }

    return NextResponse.json({
      ok: true,
      admitCardEligible,
      paymentBlockedReason,
      application: {
        ...app,
        qrToken: app.qrToken || computeAdmissionVerifyToken(app.id, app.applicationCode),
        paymentSummary: app.paymentSummary
          ? { ...app.paymentSummary, paymentStatus: effectivePaymentStatus }
          : undefined,
      },
      invoice,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to locate admission record' },
      { status: 500 }
    );
  }
}
