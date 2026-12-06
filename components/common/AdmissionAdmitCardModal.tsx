'use client';

import React, { useEffect, useState } from 'react';
import {
  AcademicClass,
  AdmissionApplication,
  AdmissionFormConfig,
  AdmitCardTemplateConfig,
  CMSConfig,
} from '@/lib/types';
import { DEFAULT_ADMISSION_FORM_CONFIG } from '@/lib/defaults';
import { formatDateDDMMYYYY, resolveAdmissionSignatory } from '@/lib/academic-helpers';
import { generateQrDataUrl } from '@/lib/qr';
import {
  Printer,
  X,
  Calendar,
  MapPin,
  Clock,
  Award,
  ShieldCheck,
  AlertCircle,
  Lock,
  Scissors,
} from 'lucide-react';

export interface AdmitCardSheetProps {
  application: AdmissionApplication;
  cmsConfig: CMSConfig;
  classObj?: AcademicClass;
  admissionFormConfig?: AdmissionFormConfig;
  templateOverride?: AdmitCardTemplateConfig;
  compact?: boolean;
}

const ACCENT_MAP: Record<
  AdmitCardTemplateConfig['accentColor'],
  { headerBg: string; border: string; badgeBg: string; subtleBg: string }
> = {
  slate: {
    headerBg: 'bg-slate-900 text-white',
    border: 'border-slate-900',
    badgeBg: 'bg-slate-900 text-white',
    subtleBg: 'bg-slate-50 border-slate-300',
  },
  maroon: {
    headerBg: 'bg-[#781f00] text-white',
    border: 'border-[#781f00]',
    badgeBg: 'bg-[#781f00] text-white',
    subtleBg: 'bg-orange-50/40 border-orange-200',
  },
  navy: {
    headerBg: 'bg-[#003b66] text-white',
    border: 'border-[#003b66]',
    badgeBg: 'bg-[#003b66] text-white',
    subtleBg: 'bg-sky-50/40 border-sky-200',
  },
  emerald: {
    headerBg: 'bg-[#004930] text-white',
    border: 'border-[#004930]',
    badgeBg: 'bg-[#004930] text-white',
    subtleBg: 'bg-emerald-50/40 border-emerald-200',
  },
};

export function AdmitCardSheet({
  application,
  cmsConfig,
  classObj,
  admissionFormConfig,
  templateOverride,
  compact = false,
}: AdmitCardSheetProps) {
  const [qrUrl, setQrUrl] = useState('');

  const tpl: AdmitCardTemplateConfig = {
    ...DEFAULT_ADMISSION_FORM_CONFIG.admitCardTemplate!,
    ...(admissionFormConfig?.admitCardTemplate || {}),
    ...(templateOverride || {}),
  };

  const signatory = resolveAdmissionSignatory(admissionFormConfig, 'admitCard', cmsConfig);
  const accent = ACCENT_MAP[tpl.accentColor] || ACCENT_MAP.slate;

  const isCompact = compact || tpl.paperLayout === 'two-up-a4';

  useEffect(() => {
    if (!tpl.showQrVerification) {
      setQrUrl('');
      return;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const vtParam = application.qrToken ? `&vt=${encodeURIComponent(application.qrToken)}` : '';
    const verifyText = origin
      ? `${origin}/admissions?code=${encodeURIComponent(application.applicationCode)}${vtParam}`
      : application.applicationCode;
    void generateQrDataUrl(verifyText).then(setQrUrl);
  }, [application.applicationCode, application.qrToken, tpl.showQrVerification]);

  const testRoll =
    application.testRollNumber ||
    `ADM-${(application.targetAcademicYear || '27').slice(-2)}-${application.applicationCode.slice(-4)}`;
  const examDate = classObj?.examDate || 'To be announced';
  const examTime = classObj?.examTime || '10:00 AM – 12:00 PM';
  const examVenue = application.examVenue || classObj?.examVenue || 'Main Campus Examination Building';
  const examRoom = application.examRoom || 'Hall 101';
  const seatNumber = application.seatNumber || testRoll.slice(-3);

  const frameClass =
    tpl.borderStyle === 'double'
      ? `border-[3px] border-double ${accent.border}`
      : tpl.borderStyle === 'classic'
      ? `border-2 ${accent.border}`
      : 'border border-slate-400';

  const rawOp = Number(tpl.watermarkOpacity ?? 6);
  const watermarkOpacity = Math.min(
    0.18,
    Math.max(0.02, rawOp > 1 ? rawOp / 100 : rawOp)
  );

  return (
    <div
      className={`relative bg-white text-slate-900 rounded-lg box-border overflow-hidden ${frameClass} ${
        isCompact ? 'admit-card-compact p-3.5 space-y-2.5 text-[11px]' : 'p-6 space-y-4 text-xs'
      }`}
    >
      {/* Optional Institutional Crest Watermark */}
      {tpl.showWatermark && cmsConfig.crestUrl && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          style={{ opacity: watermarkOpacity }}
          aria-hidden="true"
        >
          <img
            src={cmsConfig.crestUrl}
            alt=""
            className="w-56 h-56 object-contain grayscale"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      <div className="relative z-10 flex flex-col justify-between h-full gap-2.5">
        {/* Header */}
        <div
          className={`text-center border-b-2 ${accent.border} ${
            isCompact ? 'pb-2 space-y-1' : 'pb-3 space-y-1.5'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-left min-w-0">
              {tpl.showCrest &&
                (cmsConfig.crestUrl ? (
                  <img
                    src={cmsConfig.crestUrl}
                    alt={cmsConfig.schoolName}
                    className={`${isCompact ? 'w-10 h-10' : 'w-12 h-12'} object-contain shrink-0`}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className={`${isCompact ? 'w-9 h-9 text-sm' : 'w-11 h-11 text-lg'} rounded-lg ${accent.headerBg} flex items-center justify-center font-bold shrink-0`}
                  >
                    {cmsConfig.schoolName?.charAt(0) || 'S'}
                  </div>
                ))}
              <div className="min-w-0">
                <h1
                  className={`${
                    isCompact ? 'text-sm' : 'text-base sm:text-lg'
                  } font-extrabold uppercase tracking-tight text-slate-950 truncate`}
                >
                  {cmsConfig.schoolName || 'Educational Institute'}
                </h1>
                <p className="text-[10px] text-slate-600 font-medium truncate">
                  {cmsConfig.address} {cmsConfig.eiin ? `• EIIN: ${cmsConfig.eiin}` : ''}
                </p>
              </div>
            </div>

            {tpl.showQrVerification && qrUrl && (
              <img
                src={qrUrl}
                alt="QR Verification"
                className={`${isCompact ? 'w-11 h-11' : 'w-14 h-14'} border border-slate-300 p-0.5 bg-white shrink-0`}
                referrerPolicy="no-referrer"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <span
              className={`inline-block px-3.5 py-0.5 rounded font-extrabold uppercase tracking-wider ${
                isCompact ? 'text-[10px]' : 'text-[11px]'
              } ${accent.badgeBg}`}
            >
              {tpl.title || 'ADMISSION TEST ADMIT CARD'} — {application.targetAcademicYear || '2027'}
            </span>
            {tpl.subtitle && (
              <span className="text-[10px] font-semibold text-slate-600">{tpl.subtitle}</span>
            )}
          </div>
        </div>

        {/* Key Roll & Tracking Bar */}
        <div
          className={`grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border ${accent.subtleBg} ${
            isCompact ? 'px-2.5 py-1.5' : 'p-3'
          }`}
        >
          <div>
            <span className="text-[9px] uppercase font-bold text-slate-500 block">Test Roll No</span>
            <span
              className={`${
                isCompact ? 'text-xs' : 'text-sm sm:text-base'
              } font-extrabold text-slate-950 font-mono tabular-nums tracking-wider`}
            >
              {testRoll}
            </span>
          </div>
          <div>
            <span className="text-[9px] uppercase font-bold text-slate-500 block">Application ID</span>
            <span className="text-xs font-bold text-slate-800 font-mono tabular-nums">
              {application.applicationCode}
            </span>
          </div>
          <div>
            <span className="text-[9px] uppercase font-bold text-slate-500 block">Applying Class</span>
            <span className="text-xs font-bold text-slate-900">{application.grade}</span>
          </div>
          {tpl.showShiftGroup && (
            <div>
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Shift / Group</span>
              <span className="text-[11px] font-semibold text-slate-800">
                {application.shift || 'Morning'} &bull; {application.group || 'General'}
              </span>
            </div>
          )}
        </div>

        {/* Candidate Particulars & Photo */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-start">
          <div
            className={`${
              tpl.showPhoto ? 'sm:col-span-3' : 'sm:col-span-4'
            } space-y-1 border border-slate-200 rounded-lg ${isCompact ? 'p-2' : 'p-3'} bg-slate-50/50`}
          >
            <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
              <span className="text-slate-500 font-semibold">Candidate Name:</span>
              <span className="col-span-2 font-bold text-slate-950 uppercase">{application.applicantName}</span>
            </div>
            {tpl.showBanglaName && application.banglaName && (
              <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                <span className="text-slate-500 font-semibold">Bangla Name:</span>
                <span className="col-span-2 font-bold text-slate-900">{application.banglaName}</span>
              </div>
            )}
            {tpl.showParents && (
              <>
                <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                  <span className="text-slate-500 font-semibold">Father&apos;s Name:</span>
                  <span className="col-span-2 text-slate-900 font-medium">
                    {application.fatherName || 'N/A'}
                  </span>
                </div>
                <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                  <span className="text-slate-500 font-semibold">Mother&apos;s Name:</span>
                  <span className="col-span-2 text-slate-900 font-medium">
                    {application.motherName || 'N/A'}
                  </span>
                </div>
              </>
            )}
            {tpl.showDob && (
              <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                <span className="text-slate-500 font-semibold">Date of Birth:</span>
                <span className="col-span-2 text-slate-900 font-mono tabular-nums">
                  {application.dateOfBirth ? formatDateDDMMYYYY(application.dateOfBirth) : 'N/A'}
                </span>
              </div>
            )}
            {tpl.showPhone && (
              <div className="grid grid-cols-3 py-0.5">
                <span className="text-slate-500 font-semibold">Contact Mobile:</span>
                <span className="col-span-2 text-slate-900 font-mono tabular-nums">
                  {application.phone || 'N/A'}
                </span>
              </div>
            )}
          </div>

          {tpl.showPhoto && (
            <div className="flex flex-col items-center justify-center">
              <div
                className={`${
                  isCompact ? 'w-20 h-24' : 'w-28 h-34'
                } rounded border-2 border-slate-400 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0`}
              >
                {application.avatarUrl ? (
                  <img
                    src={application.avatarUrl}
                    alt={application.applicantName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-[9px] text-slate-400 font-semibold text-center p-1.5">
                    Passport Photo
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Exam Schedule & Venue Allotment */}
        <div className={`border-2 ${accent.border} rounded-lg overflow-hidden`}>
          <div className={`${accent.headerBg} px-3 py-1 font-bold text-[10px] uppercase tracking-wider flex items-center gap-1.5`}>
            <Calendar className="w-3 h-3" />
            <span>Examination Schedule &amp; Center Allotment</span>
          </div>
          <div
            className={`${
              isCompact ? 'p-2' : 'p-3'
            } bg-white grid grid-cols-1 sm:grid-cols-3 gap-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200`}
          >
            <div className="sm:pr-2">
              <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-600" />
                <span>Exam Date &amp; Time</span>
              </span>
              <p className="font-extrabold text-slate-950 mt-0.5">{examDate}</p>
              <p className="text-slate-700 font-semibold text-[10px]">{examTime}</p>
            </div>
            <div className="pt-1.5 sm:pt-0 sm:px-2.5">
              <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center gap-1">
                <MapPin className="w-3 h-3 text-slate-600" />
                <span>Examination Venue</span>
              </span>
              <p className="font-bold text-slate-900 mt-0.5">{examVenue}</p>
              <p className="text-slate-600 text-[9.5px] truncate">
                {cmsConfig.address || 'Main Campus'}
              </p>
            </div>
            {tpl.showRoomSeat && (
              <div className="pt-1.5 sm:pt-0 sm:pl-2.5">
                <span className="text-[9px] font-bold text-slate-500 uppercase">Room &amp; Seat</span>
                <p className="font-bold text-slate-900 mt-0.5">{examRoom}</p>
                <p className="text-slate-950 font-extrabold font-mono tabular-nums text-[11px]">
                  Seat No: {seatNumber}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Instructions */}
        {tpl.instructions && tpl.instructions.length > 0 && (
          <div
            className={`${
              isCompact ? 'px-2.5 py-1.5 text-[9px]' : 'p-2.5 text-[10px]'
            } rounded-lg bg-amber-50/70 border border-amber-200/90 text-amber-950 space-y-0.5`}
          >
            <div className="font-bold flex items-center gap-1 text-amber-900 uppercase tracking-wider">
              <AlertCircle className="w-3 h-3 text-amber-700 shrink-0" />
              <span>Important Instructions for Candidate</span>
            </div>
            <ul
              className={`list-disc list-inside text-slate-700 pl-0.5 ${
                isCompact ? 'grid grid-cols-2 gap-x-3 gap-y-0' : 'space-y-0.5'
              }`}
            >
              {(isCompact ? tpl.instructions.slice(0, 4) : tpl.instructions).map((line, i) => (
                <li key={i} className="truncate sm:whitespace-normal">
                  {line}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Signatures */}
        <div className={`${isCompact ? 'pt-3' : 'pt-6'} flex items-end justify-between text-center px-2`}>
          <div className="w-36 border-t border-slate-700 pt-1">
            <span className="text-[10px] font-bold text-slate-700 block">Candidate&apos;s Signature</span>
            {!isCompact && (
              <span className="text-[8.5px] text-slate-400 block">(In presence of invigilator)</span>
            )}
          </div>

          {signatory.showSchoolSeal && (
            <div className="flex flex-col items-center">
              <div
                className={`${
                  isCompact ? 'w-11 h-11 text-[7px]' : 'w-14 h-14 text-[8px]'
                } rounded-full border border-dashed border-slate-400 flex items-center justify-center text-slate-500 uppercase font-semibold text-center leading-tight`}
              >
                Institute<br />Seal
              </div>
            </div>
          )}

          <div className="w-44 text-center">
            {signatory.signatureImageUrl && (
              <img
                src={signatory.signatureImageUrl}
                alt={signatory.designation}
                className={`${isCompact ? 'h-6' : 'h-8'} mx-auto mb-0.5 object-contain`}
                referrerPolicy="no-referrer"
              />
            )}
            <div className="border-t border-slate-700 pt-1">
              {signatory.name && (
                <span className="text-[10px] font-bold text-slate-950 block">{signatory.name}</span>
              )}
              <span className="text-[10px] font-bold text-slate-800 block">
                {signatory.designation}
              </span>
              <span className="text-[8.5px] text-slate-600 block">
                {cmsConfig.schoolName || 'Admission Committee'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AdmissionAdmitCardModalProps {
  application: AdmissionApplication;
  cmsConfig: CMSConfig;
  classObj?: AcademicClass;
  admissionFormConfig?: AdmissionFormConfig;
  allowUnpaidPreview?: boolean;
  onClose: () => void;
}

export default function AdmissionAdmitCardModal({
  application,
  cmsConfig,
  classObj,
  admissionFormConfig,
  allowUnpaidPreview = false,
  onClose,
}: AdmissionAdmitCardModalProps) {
  const feeAmount = application.paymentSummary?.feeAmount ?? 0;
  const payStatus = application.paymentSummary?.paymentStatus;
  const isPaymentCleared =
    allowUnpaidPreview ||
    feeAmount <= 0 ||
    payStatus === 'Paid' ||
    payStatus === 'Not Required' ||
    application.paymentSummary?.paymentChannel === 'Waived';

  const handlePrint = () => {
    if (!isPaymentCleared) return;
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-surface rounded-2xl shadow-2xl border border-outline-variant/30 flex flex-col max-h-[92vh] overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-outline-variant/20 bg-surface-container-low shrink-0 no-print">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-primary" />
            <h2 className="text-sm font-bold text-on-surface">Admission Test Admit Card</h2>
          </div>
          <div className="flex items-center gap-2">
            {isPaymentCleared && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95 shadow-sm transition-opacity cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Admit Card</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Document Area */}
        <div className="p-4 sm:p-6 overflow-y-auto bg-surface-container-lowest">
          {!isPaymentCleared ? (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center space-y-3 text-xs text-amber-950">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold">Admit Card Locked — Fee Payment Required</h3>
              <p className="max-w-md mx-auto leading-relaxed">
                Application <strong className="font-mono">{application.applicationCode}</strong> has an unpaid fee of{' '}
                <strong className="font-mono tabular-nums">৳{feeAmount.toLocaleString()}</strong> (Status:{' '}
                <strong>{payStatus || 'Pending Verification'}</strong>).
              </p>
              <p className="text-[11px] text-amber-900/90 max-w-md mx-auto">
                Please submit your Application Payment Slip at the school office cash counter or await MFS verification. Once cash is received by the office, your Admit Card and Test Roll unlock automatically.
              </p>
            </div>
          ) : (
            <div className="a4-admit-card-sheet">
              <AdmitCardSheet
                application={application}
                cmsConfig={cmsConfig}
                classObj={classObj}
                admissionFormConfig={admissionFormConfig}
              />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-outline-variant/20 bg-surface-container flex items-center justify-between no-print">
          <span className="text-xs text-on-surface-variant flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>
              {isPaymentCleared
                ? 'Admit Card ready for official A4 printing.'
                : 'Complete fee payment at office counter or via MFS to unlock Admit Card.'}
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-semibold hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              Close
            </button>
            {isPaymentCleared && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95 shadow-sm transition-opacity cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Admit Card</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface BulkAdmitCardPrintModalProps {
  applications: AdmissionApplication[];
  cmsConfig: CMSConfig;
  academicClasses: AcademicClass[];
  admissionFormConfig?: AdmissionFormConfig;
  title?: string;
  onClose: () => void;
}

export function BulkAdmitCardPrintModal({
  applications,
  cmsConfig,
  academicClasses,
  admissionFormConfig,
  title = 'Bulk Admit Card Batch Print',
  onClose,
}: BulkAdmitCardPrintModalProps) {
  const defaultLayout = admissionFormConfig?.admitCardTemplate?.paperLayout || 'two-up-a4';
  const [layout, setLayout] = useState<'single-a4' | 'two-up-a4'>(defaultLayout);

  const pages: AdmissionApplication[][] = [];
  const step = layout === 'two-up-a4' ? 2 : 1;
  for (let i = 0; i < applications.length; i += step) {
    pages.push(applications.slice(i, i + step));
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center">
      {/* Toolbar */}
      <div className="w-full max-w-[205mm] bg-white rounded-2xl border border-outline-variant/30 px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3 shadow-lg no-print">
        <div>
          <div className="text-xs font-bold text-on-surface flex items-center gap-2">
            <Award className="w-4 h-4 text-primary" />
            <span>{title}</span>
          </div>
          <div className="text-[11px] text-on-surface-variant">
            {applications.length} admit card(s) across {pages.length} A4 page(s).
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-outline-variant/30 bg-surface-container-low p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setLayout('two-up-a4')}
              className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                layout === 'two-up-a4' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
              }`}
            >
              2-up Half A4
            </button>
            <button
              type="button"
              onClick={() => setLayout('single-a4')}
              className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                layout === 'single-a4' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
              }`}
            >
              Full A4 Each
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print All ({applications.length})
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-surface-container text-on-surface-variant cursor-pointer"
            aria-label="Close bulk admit modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Printable Batch Pages */}
      <div className="a4-admit-card-sheet space-y-6 w-full max-w-[198mm]">
        {pages.map((pair, pageIdx) => (
          <div
            key={`page-${pageIdx}`}
            className="a4-admit-card-batch-page bg-white rounded-xl p-2 shadow-xl space-y-3"
          >
            {pair.map((app, idxInPage) => {
              const clsObj =
                academicClasses.find(
                  (c) =>
                    c.name === app.grade &&
                    (!app.targetAcademicYear ||
                      c.activeCycle === app.targetAcademicYear ||
                      c.intakeYear === app.targetAcademicYear)
                ) || academicClasses.find((c) => c.name === app.grade);
              return (
                <React.Fragment key={app.id}>
                  <AdmitCardSheet
                    application={app}
                    cmsConfig={cmsConfig}
                    classObj={clsObj}
                    admissionFormConfig={admissionFormConfig}
                    compact={layout === 'two-up-a4'}
                  />
                  {layout === 'two-up-a4' && idxInPage === 0 && pair.length > 1 && (
                    <div className="relative flex items-center justify-center py-0.5">
                      <div className="w-full border-t border-dashed border-slate-400" />
                      <span className="absolute bg-white px-2 text-[8.5px] font-mono uppercase tracking-widest text-slate-400 inline-flex items-center gap-1">
                        <Scissors className="w-2.5 h-2.5" />
                        Cut Here
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
