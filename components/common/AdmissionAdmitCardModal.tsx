'use client';

import React, { useRef } from 'react';
import { AdmissionApplication, CMSConfig, AcademicClass } from '@/lib/types';
import { Printer, X, Calendar, MapPin, Clock, Award, ShieldCheck, AlertCircle, Lock } from 'lucide-react';

interface AdmissionAdmitCardModalProps {
  application: AdmissionApplication;
  cmsConfig: CMSConfig;
  classObj?: AcademicClass;
  allowUnpaidPreview?: boolean;
  onClose: () => void;
}

export default function AdmissionAdmitCardModal({
  application,
  cmsConfig,
  classObj,
  allowUnpaidPreview = false,
  onClose,
}: AdmissionAdmitCardModalProps) {
  const printRef = useRef<HTMLDivElement>(null);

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

  const testRoll =
    application.testRollNumber ||
    `ADM-${(application.targetAcademicYear || '27').slice(-2)}-${application.applicationCode.slice(-4)}`;
  const examDate = classObj?.examDate || 'Saturday, 12 December 2026';
  const examTime = classObj?.examTime || '10:00 AM – 12:00 PM';
  const examVenue = application.examVenue || classObj?.examVenue || 'Main Campus Examination Building';
  const examRoom = application.examRoom || 'Hall 201 (Second Floor)';
  const seatNumber = application.seatNumber || testRoll.slice(-3);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #admit-card-printable, #admit-card-printable * {
            visibility: visible;
          }
          #admit-card-printable {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 12mm 15mm;
            border: 2px solid #000 !important;
            box-shadow: none !important;
            background: #fff !important;
            color: #000 !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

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
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95 shadow-sm transition-opacity cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Admit Card</span>
              </button>
            )}
            <button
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
          <div
            id="admit-card-printable"
            ref={printRef}
            className="bg-white text-slate-900 border-2 border-slate-900 rounded-xl p-5 sm:p-7 shadow-sm space-y-5 text-xs font-sans"
          >
            {/* Institute Header */}
            <div className="text-center pb-3 border-b-2 border-slate-800 space-y-1">
              <div className="flex items-center justify-center gap-3">
                {cmsConfig.crestUrl ? (
                  <img
                    src={cmsConfig.crestUrl}
                    alt="Logo"
                    className="w-12 h-12 object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-lg">
                    {cmsConfig.schoolName?.charAt(0) || 'S'}
                  </div>
                )}
                <div>
                  <h1 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-slate-950">
                    {cmsConfig.schoolName || 'Adroit Model High School & College'}
                  </h1>
                  <p className="text-[11px] text-slate-600 font-medium">
                    {cmsConfig.address || 'Education Board Recognized Institute · Dhaka, Bangladesh'}
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <span className="inline-block px-4 py-1 rounded bg-slate-900 text-white font-extrabold text-xs uppercase tracking-widest">
                  ADMISSION TEST ADMIT CARD — {application.targetAcademicYear || '2027'}
                </span>
              </div>
            </div>

            {/* Test Roll & Key Identifiers Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-100 p-3 rounded-lg border border-slate-300">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Test Roll No</span>
                <span className="text-sm sm:text-base font-extrabold text-slate-950 font-mono tracking-wider">
                  {testRoll}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Tracking Code</span>
                <span className="text-xs font-bold text-slate-800 font-mono">
                  {application.applicationCode}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Class Applied</span>
                <span className="text-xs font-bold text-slate-900">
                  {application.grade}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Shift / Group</span>
                <span className="text-xs font-semibold text-slate-800">
                  {application.shift || 'Morning'} &bull; {application.group || 'General'}
                </span>
              </div>
            </div>

            {/* Candidate Details & Photo Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-start">
              <div className="sm:col-span-3 space-y-1.5 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                  <span className="text-slate-500 font-semibold">Candidate Name:</span>
                  <span className="col-span-2 font-bold text-slate-950 uppercase">{application.applicantName}</span>
                </div>
                {application.banglaName && (
                  <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                    <span className="text-slate-500 font-semibold">Bangla Name:</span>
                    <span className="col-span-2 font-bold text-slate-900">{application.banglaName}</span>
                  </div>
                )}
                <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                  <span className="text-slate-500 font-semibold">Father&apos;s Name:</span>
                  <span className="col-span-2 text-slate-900 font-medium">{application.fatherName || 'N/A'}</span>
                </div>
                <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                  <span className="text-slate-500 font-semibold">Mother&apos;s Name:</span>
                  <span className="col-span-2 text-slate-900 font-medium">{application.motherName || 'N/A'}</span>
                </div>
                <div className="grid grid-cols-3 py-0.5 border-b border-slate-200/80">
                  <span className="text-slate-500 font-semibold">Date of Birth:</span>
                  <span className="col-span-2 text-slate-900 font-medium">{application.dateOfBirth || 'N/A'}</span>
                </div>
                <div className="grid grid-cols-3 py-0.5">
                  <span className="text-slate-500 font-semibold">Contact Phone:</span>
                  <span className="col-span-2 text-slate-900 font-mono">{application.phone || 'N/A'}</span>
                </div>
              </div>

              {/* Photo Box */}
              <div className="flex flex-col items-center justify-center">
                <div className="w-28 h-36 rounded border-2 border-slate-400 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                  {application.avatarUrl ? (
                    <img
                      src={application.avatarUrl}
                      alt={application.applicantName}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400 font-semibold text-center p-2">
                      Affix Passport Photo
                    </span>
                  )}
                </div>
                <span className="text-[9px] text-slate-500 mt-1 uppercase font-semibold">Candidate Photo</span>
              </div>
            </div>

            {/* Exam Schedule & Allotment Box */}
            <div className="border-2 border-slate-800 rounded-lg overflow-hidden">
              <div className="bg-slate-900 text-white px-3 py-1.5 font-bold text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Admission Examination Schedule & Venue Allotment</span>
              </div>
              <div className="p-3 bg-white grid grid-cols-1 sm:grid-cols-3 gap-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="sm:pr-2">
                  <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-600" />
                    <span>Exam Date & Time</span>
                  </span>
                  <p className="font-extrabold text-slate-950 mt-0.5">{examDate}</p>
                  <p className="text-slate-700 font-semibold text-[11px]">{examTime}</p>
                </div>
                <div className="pt-2 sm:pt-0 sm:px-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-600" />
                    <span>Examination Venue</span>
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">{examVenue}</p>
                  <p className="text-slate-600 text-[10px]">{cmsConfig.address || 'Main Institutional Campus'}</p>
                </div>
                <div className="pt-2 sm:pt-0 sm:pl-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Room & Seat Allocation</span>
                  <p className="font-bold text-slate-900 mt-0.5">{examRoom}</p>
                  <p className="text-slate-950 font-extrabold font-mono text-xs">Seat No: {seatNumber}</p>
                </div>
              </div>
            </div>

            {/* Important Instructions for Candidate */}
            <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200/90 text-amber-950 text-[10px] space-y-1">
              <div className="font-bold flex items-center gap-1 text-amber-900">
                <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="uppercase tracking-wider">Crucial Instructions for Candidates:</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-slate-700 pl-1">
                <li>Candidates must bring this original printed Admit Card to the examination hall.</li>
                <li>Report to the assigned examination room at least 30 minutes before the scheduled time.</li>
                <li>Use black ballpoint pen for written answers. 2B pencil may be used for diagrams or MCQ sheets.</li>
                <li>Mobile phones, smartwatches, calculators, or any unauthorized materials are strictly forbidden.</li>
                <li>Final merit list and waiting list will be published online and on the institute notice board.</li>
              </ul>
            </div>

            {/* Signatures */}
            <div className="pt-8 flex items-end justify-between text-center px-4">
              <div className="w-40 border-t border-slate-700 pt-1">
                <span className="text-[10px] font-bold text-slate-700 block">Candidate&apos;s Signature</span>
                <span className="text-[9px] text-slate-400 block">(Signed in presence of invigilator)</span>
              </div>

              <div className="flex flex-col items-center">
                <div className="w-16 h-16 rounded-full border-2 border-dashed border-slate-300 flex items-center justify-center text-[8px] text-slate-400 uppercase font-semibold text-center leading-tight">
                  Institute<br />Seal
                </div>
              </div>

              <div className="w-44 border-t border-slate-700 pt-1">
                <span className="text-[10px] font-bold text-slate-900 block">Convener / Principal</span>
                <span className="text-[9px] text-slate-600 block">Admission Examination Committee</span>
              </div>
            </div>
          </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-outline-variant/20 bg-surface-container flex items-center justify-between no-print">
          <span className="text-xs text-on-surface-variant flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>
              {isPaymentCleared
                ? 'Admit Card is verified with official Institute Seal.'
                : 'Complete fee payment at office counter or via MFS to unlock Admit Card.'}
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-semibold hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              Close
            </button>
            {isPaymentCleared && (
              <button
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
