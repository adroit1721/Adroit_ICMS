'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CalendarX2,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  FileText,
  GraduationCap,
  Lock,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import {
  AdmissionApplication,
  AdmissionFeeItem,
  Student,
  StudentInvoice,
  StudentReAdmissionState,
} from '@/lib/types';
import {
  classMatchesEnabledWings,
  deduplicateClassesByName,
  formatGroupSectionDisplay,
  formatInstituteSessionBanner,
  getAvailableAdmissionSessions,
  resolveAdmissionSignatory,
} from '@/lib/academic-helpers';
import { autoFormatDDMMYYYYInput, parseDDMMYYYYToISO } from '@/lib/student-schema';
import PublicShell from '@/components/public/PublicShell';
import StudentSchemaAdmissionForm from '@/components/common/StudentSchemaAdmissionForm';
import AdmissionApplicationSlipModal from '@/components/common/AdmissionApplicationSlipModal';
import DualCopyPaymentReceiptModal from '@/components/common/DualCopyPaymentReceiptModal';
import AdmissionAdmitCardModal from '@/components/common/AdmissionAdmitCardModal';

interface ReAdmissionLookupResponse {
  eligible: boolean;
  error?: string;
  studentSummary?: {
    fullName: string;
    className: string;
    rollNumber: number;
    academicYear: string;
  };
  reAdmissionState?: StudentReAdmissionState;
  prefill?: Partial<Student> & { id: string; systemId: string };
  intake?: {
    open: boolean;
    feeAmount: number;
    feeBreakdown: AdmissionFeeItem[];
    academicYear: string;
  };
  existingApplication?: AdmissionApplication | null;
  existingInvoice?: StudentInvoice | null;
}

function AdmissionsContent() {
  const { state, refreshFromServer } = useERPStore();
  const {
    cmsConfig,
    admissionFormConfig,
    academicClasses,
    subjects,
    instituteRules,
    mfsConfig,
  } = state;

  const intakeAnn = admissionFormConfig?.intakeAnnouncement;
  const wingFilteredClasses = academicClasses.filter((c) =>
    classMatchesEnabledWings(c, instituteRules)
  );
  const rawClasses = wingFilteredClasses.length > 0 ? wingFilteredClasses : academicClasses;
  const effectiveClasses = deduplicateClassesByName(
    rawClasses,
    intakeAnn?.targetAcademicYear,
    instituteRules
  );
  const effectiveOpenNewClasses = effectiveClasses.filter((c) =>
    intakeAnn?.status === 'Open' && intakeAnn.openNewClasses.length > 0
      ? intakeAnn.openNewClasses.includes(c.name) && c.openForNewAdmission !== false
      : c.openForNewAdmission !== false
  );
  const openNewClasses = effectiveOpenNewClasses;

  const availableSessions = getAvailableAdmissionSessions(
    instituteRules,
    intakeAnn,
    academicClasses.map((c) => c.intakeYear || c.activeCycle || '')
  );
  const deskSignatory = resolveAdmissionSignatory(admissionFormConfig, 'applicationForm', cmsConfig);

  const [portalMode, setPortalMode] = useState<'new' | 're-admission' | 'admit-card' | 'track'>('new');

  // Post-submission confirmation screen state (New Admission)
  const [submittedApplicationResult, setSubmittedApplicationResult] = useState<{
    application: AdmissionApplication;
    invoice: StudentInvoice | null;
  } | null>(null);
  const [copiedAppCode, setCopiedAppCode] = useState(false);
  const [formResetCounter, setFormResetCounter] = useState(0);

  // Re-admission lookup state
  const [prevYear, setPrevYear] = useState(
    instituteRules?.activeAcademicYear || availableSessions[0]?.year || String(new Date().getFullYear())
  );
  const [prevClass, setPrevClass] = useState(effectiveClasses[0]?.name || 'Class 6');
  const [prevRoll, setPrevRoll] = useState('');
  const [verifyBy, setVerifyBy] = useState<'dob' | 'systemId'>('dob');
  const [verifyDob, setVerifyDob] = useState('');
  const [verifySystemId, setVerifySystemId] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<ReAdmissionLookupResponse | null>(null);
  const [showReAdmissionForm, setShowReAdmissionForm] = useState(false);

  // Track & Print Slip 2-Path state (New Admission vs Re-Admission)
  const [trackPath, setTrackPath] = useState<'new' | 're-admission'>('new');
  const [trackIntakeYear, setTrackIntakeYear] = useState<string>('ALL');
  const [trackClass, setTrackClass] = useState<string>('ALL');
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackDob, setTrackDob] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedResult, setTrackedResult] = useState<{
    application: AdmissionApplication;
    invoice: StudentInvoice | null;
    admitCardEligible?: boolean;
    paymentBlockedReason?: string;
  } | null>(null);

  // Track Path 2: Re-admission slip lookup
  const [trackRePrevYear, setTrackRePrevYear] = useState(
    instituteRules?.activeAcademicYear || availableSessions[0]?.year || String(new Date().getFullYear())
  );
  const [trackRePrevClass, setTrackRePrevClass] = useState(effectiveClasses[0]?.name || 'Class 6');
  const [trackRePrevRoll, setTrackRePrevRoll] = useState('');
  const [trackReSystemId, setTrackReSystemId] = useState('');
  const [trackReDob, setTrackReDob] = useState('');
  const [trackReLoading, setTrackReLoading] = useState(false);
  const [trackReError, setTrackReError] = useState<string | null>(null);
  const [trackReResult, setTrackReResult] = useState<ReAdmissionLookupResponse | null>(null);

  // Quick Admit Card lookup by Application ID state
  const [admitLookupCode, setAdmitLookupCode] = useState('');
  const [admitLookupVerifier, setAdmitLookupVerifier] = useState('');
  const [admitLookupLoading, setAdmitLookupLoading] = useState(false);
  const [admitLookupError, setAdmitLookupError] = useState<string | null>(null);
  const [admitLookupResult, setAdmitLookupResult] = useState<{
    application: AdmissionApplication;
    invoice: StudentInvoice | null;
    admitCardEligible: boolean;
    paymentBlockedReason?: string;
  } | null>(null);

  // Slip, Dual Receipt & Admit Card print modals
  const [slipModal, setSlipModal] = useState<{
    application: AdmissionApplication;
    invoice: StudentInvoice | null;
  } | null>(null);
  const [receiptModal, setReceiptModal] = useState<{
    application: AdmissionApplication;
    invoice: StudentInvoice | null;
  } | null>(null);
  const [admitCardApp, setAdmitCardApp] = useState<AdmissionApplication | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const vt = params.get('vt');
      const mode = params.get('mode');
      if (code) {
        if (mode === 'admit-card') {
          setPortalMode('admit-card');
          setAdmitLookupCode(code.toUpperCase());
        } else {
          setPortalMode('track');
          setTrackPath('new');
          setTrackCode(code.toUpperCase());
          if (vt) {
            setTrackLoading(true);
            void fetch('/api/admissions/track', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'erp-client',
              },
              body: JSON.stringify({
                applicationCode: code.trim().toUpperCase(),
                verifyToken: vt.trim(),
              }),
            })
              .then((r) => r.json())
              .then((json: {
                ok?: boolean;
                error?: string;
                admitCardEligible?: boolean;
                paymentBlockedReason?: string;
                application?: AdmissionApplication;
                invoice?: StudentInvoice | null;
              }) => {
                if (json.ok && json.application) {
                  setTrackedResult({
                    application: json.application,
                    invoice: json.invoice || null,
                    admitCardEligible: json.admitCardEligible,
                    paymentBlockedReason: json.paymentBlockedReason,
                  });
                } else if (json.error) {
                  setTrackError(json.error);
                }
              })
              .catch(() => undefined)
              .finally(() => setTrackLoading(false));
          }
        }
      } else if (mode === 're-admission') {
        setPortalMode('re-admission');
      } else if (mode === 'admit-card') {
        setPortalMode('admit-card');
      } else if (mode === 'track') {
        setPortalMode('track');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleReAdmissionLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);
    setShowReAdmissionForm(false);

    if (!prevClass || !prevRoll.trim()) {
      setLookupError('Enter your Previous Class and Previous Roll Number.');
      return;
    }

    let dobIso = '';
    if (verifyBy === 'dob') {
      dobIso = parseDDMMYYYYToISO(verifyDob) || verifyDob.trim();
      if (!dobIso) {
        setLookupError('Enter Date of Birth in DD/MM/YYYY format.');
        return;
      }
    } else if (!verifySystemId.trim()) {
      setLookupError('Enter your Student System ID.');
      return;
    }

    setLookupLoading(true);
    try {
      const res = await fetch('/api/admissions/re-admission-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          previousYear: prevYear.trim(),
          previousClass: prevClass,
          previousRoll: Number(prevRoll),
          ...(verifyBy === 'dob' ? { dateOfBirth: dobIso } : { systemId: verifySystemId.trim() }),
        }),
      });
      const json = (await res.json()) as ReAdmissionLookupResponse;
      if (!res.ok) {
        setLookupError(json.error || 'Unable to verify student record.');
        return;
      }
      setLookupResult(json);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Lookup network error.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackedResult(null);

    if (!trackCode.trim()) {
      setTrackError('Enter your Application Code (e.g. APP-8901).');
      return;
    }
    if (!trackPhone.trim() && !trackDob.trim()) {
      setTrackError('Provide either your Registered Mobile Number OR Date of Birth.');
      return;
    }

    const dobIso = trackDob.trim() ? parseDDMMYYYYToISO(trackDob) || trackDob.trim() : '';

    setTrackLoading(true);
    try {
      const res = await fetch('/api/admissions/track', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          applicationCode: trackCode.trim().toUpperCase(),
          targetAcademicYear: trackIntakeYear !== 'ALL' ? trackIntakeYear : undefined,
          grade: trackClass !== 'ALL' ? trackClass : undefined,
          phone: trackPhone.trim() || undefined,
          dateOfBirth: dobIso || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        admitCardEligible?: boolean;
        paymentBlockedReason?: string;
        application?: AdmissionApplication;
        invoice?: StudentInvoice | null;
      };
      if (!res.ok || !json.ok || !json.application) {
        setTrackError(json.error || 'Could not locate matching admission record.');
        return;
      }
      setTrackedResult({
        application: json.application,
        invoice: json.invoice || null,
        admitCardEligible: json.admitCardEligible,
        paymentBlockedReason: json.paymentBlockedReason,
      });
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to track application.');
    } finally {
      setTrackLoading(false);
    }
  };

  const handleTrackReAdmissionLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackReError(null);
    setTrackReResult(null);

    if (!trackRePrevClass || (!trackRePrevRoll.trim() && !trackReSystemId.trim())) {
      setTrackReError('Enter Previous Class along with Previous Roll Number or Student System ID.');
      return;
    }
    const dobIso = trackReDob.trim()
      ? parseDDMMYYYYToISO(trackReDob) || trackReDob.trim()
      : '';
    if (!trackReSystemId.trim() && !dobIso) {
      setTrackReError('Provide Student System ID OR Date of Birth for verification.');
      return;
    }

    setTrackReLoading(true);
    try {
      const res = await fetch('/api/admissions/re-admission-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          previousYear: trackRePrevYear.trim(),
          previousClass: trackRePrevClass,
          previousRoll: trackRePrevRoll.trim() ? Number(trackRePrevRoll) : undefined,
          systemId: trackReSystemId.trim() || undefined,
          dateOfBirth: dobIso || undefined,
        }),
      });
      const json = (await res.json()) as ReAdmissionLookupResponse;
      if (!res.ok) {
        setTrackReError(json.error || 'No matching re-admission record found.');
        return;
      }
      setTrackReResult(json);
    } catch (err) {
      setTrackReError(err instanceof Error ? err.message : 'Unable to locate re-admission slip.');
    } finally {
      setTrackReLoading(false);
    }
  };

  const handleAdmitCardLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmitLookupError(null);
    setAdmitLookupResult(null);

    const verifier = admitLookupVerifier.trim();
    if (!admitLookupCode.trim() || !verifier) {
      setAdmitLookupError(
        'Enter both your Application ID / Code and Guardian Mobile Number or Date of Birth.'
      );
      return;
    }

    const looksLikeDate = /[\/\-]/.test(verifier);
    setAdmitLookupLoading(true);
    try {
      const res = await fetch('/api/admissions/track', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          applicationCode: admitLookupCode.trim().toUpperCase(),
          ...(looksLikeDate ? { dateOfBirth: verifier } : { phone: verifier }),
          lookupMode: 'admit-card',
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        admitCardEligible?: boolean;
        paymentBlockedReason?: string;
        application?: AdmissionApplication;
        invoice?: StudentInvoice | null;
      };
      if (!res.ok || !json.ok || !json.application) {
        setAdmitLookupError(json.error || 'Could not locate admission record.');
        return;
      }
      setAdmitLookupResult({
        application: json.application,
        invoice: json.invoice || null,
        admitCardEligible: Boolean(json.admitCardEligible),
        paymentBlockedReason: json.paymentBlockedReason,
      });
      if (json.admitCardEligible) {
        setAdmitCardApp(json.application);
      }
    } catch (err) {
      setAdmitLookupError(err instanceof Error ? err.message : 'Unable to verify Admit Card.');
    } finally {
      setAdmitLookupLoading(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-8">
      {/* Portal Hero Banner */}
      <section className="rounded-3xl bg-white/85 backdrop-blur-2xl border border-outline-variant/25 shadow-sm p-6 sm:p-8 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <span
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg text-xs font-bold border ${
                cmsConfig.isAdmissionOpen
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : intakeAnn?.status === 'Announced'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant/30'
              }`}
            >
              {cmsConfig.isAdmissionOpen
                ? `${formatInstituteSessionBanner(instituteRules)} · Admissions & Re-Admissions Open`
                : intakeAnn?.status === 'Announced'
                ? `${intakeAnn.targetAcademicYear} Intake Announced · Opens Upon Annual Promotion`
                : 'New Intake Window Paused · Re-Admission & Slip Lookup Available'}
            </span>

            <h1 className="font-display-lg text-2xl sm:text-4xl font-bold text-on-surface tracking-tight">
              {admissionFormConfig.heading || 'Online Admission & Re-Admission Portal'}
            </h1>
            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              {admissionFormConfig.instructions}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 text-xs space-y-1 shrink-0 min-w-[230px]">
            <div className="font-bold text-on-surface">Admissions &amp; Accounts Desk</div>
            <div className="font-mono text-on-surface-variant">{cmsConfig.phone}</div>
            <div className="text-on-surface-variant">{cmsConfig.email}</div>
            <div className="pt-1.5 border-t border-outline-variant/20 text-[11px] text-on-surface-variant">
              Signatory: <strong className="text-on-surface">{deskSignatory.name ? `${deskSignatory.name} (${deskSignatory.designation})` : deskSignatory.designation}</strong>
            </div>
          </div>
        </div>

        {/* 4-Mode Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6 pt-5 border-t border-outline-variant/20">
          <button
            type="button"
            onClick={() => setPortalMode('new')}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
              portalMode === 'new'
                ? 'bg-primary-container text-on-primary border-primary-container shadow-xs'
                : 'bg-surface-container-low/70 border-outline-variant/30 text-on-surface hover:bg-surface-container-low'
            }`}
          >
            <UserPlus className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-xs font-bold">New Admission</div>
              <div className={`text-[11px] ${portalMode === 'new' ? 'text-on-primary/80' : 'text-on-surface-variant'}`}>
                Apply to any open class with form
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPortalMode('re-admission')}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
              portalMode === 're-admission'
                ? 'bg-primary-container text-on-primary border-primary-container shadow-xs'
                : 'bg-surface-container-low/70 border-outline-variant/30 text-on-surface hover:bg-surface-container-low'
            }`}
          >
            <UserCheck className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-xs font-bold">Re-admission (Promoted)</div>
              <div className={`text-[11px] ${portalMode === 're-admission' ? 'text-on-primary/80' : 'text-on-surface-variant'}`}>
                Generate form &amp; cash slip
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPortalMode('admit-card')}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
              portalMode === 'admit-card'
                ? 'bg-primary-container text-on-primary border-primary-container shadow-xs'
                : 'bg-surface-container-low/70 border-outline-variant/30 text-on-surface hover:bg-surface-container-low'
            }`}
          >
            <Award className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-xs font-bold">Download Admit Card</div>
              <div className={`text-[11px] ${portalMode === 'admit-card' ? 'text-on-primary/80' : 'text-on-surface-variant'}`}>
                Get Admit Card via Application ID
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPortalMode('track')}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
              portalMode === 'track'
                ? 'bg-primary-container text-on-primary border-primary-container shadow-xs'
                : 'bg-surface-container-low/70 border-outline-variant/30 text-on-surface hover:bg-surface-container-low'
            }`}
          >
            <FileSearch className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-xs font-bold">Track &amp; Print Slip</div>
              <div className={`text-[11px] ${portalMode === 'track' ? 'text-on-primary/80' : 'text-on-surface-variant'}`}>
                Reprint A4 form &amp; Money receipt
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* MODE 1: NEW ADMISSION */}
      {portalMode === 'new' && (
        <section className="space-y-6 no-print">
          {!cmsConfig.isAdmissionOpen && intakeAnn?.status === 'Announced' ? (
            <div className="rounded-3xl bg-white border border-outline-variant/25 p-7 sm:p-9 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-outline-variant/20 pb-5">
                <div className="space-y-2 max-w-2xl">
                  <div className="text-xs font-bold text-amber-800 uppercase tracking-wider">
                    Upcoming Intake Announced · Session {intakeAnn.targetAcademicYear}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-on-surface">
                    {intakeAnn.title}
                  </h2>
                  {intakeAnn.noticeText && (
                    <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                      {intakeAnn.noticeText}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs space-y-1 shrink-0 lg:max-w-xs">
                  <div className="font-bold text-amber-950">Waiting for Promotion Trigger</div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    Online applications for New Admission will open automatically as soon as Administration triggers Annual Promotion into{' '}
                    <strong className="font-mono">{intakeAnn.targetAcademicYear}</strong>.
                  </p>
                  {intakeAnn.applicationDeadline && (
                    <div className="pt-1 text-[11px] font-semibold text-amber-950">
                      Expected Deadline: {intakeAnn.applicationDeadline}
                    </div>
                  )}
                </div>
              </div>

              {/* Announced Classes & Fee Schedule Preview */}
              <div className="space-y-3">
                <div className="text-xs font-bold text-on-surface flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-primary-container" />
                  Announced New Admission Classes &amp; Fee Preview
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  {effectiveClasses
                    .filter((cls) =>
                      intakeAnn.openNewClasses.length > 0
                        ? intakeAnn.openNewClasses.includes(cls.name)
                        : cls.openForNewAdmission !== false
                    )
                    .map((cls) => {
                      const fee = cls.newAdmissionFee ?? cls.admissionFee ?? 0;
                      return (
                        <div
                          key={cls.id}
                          className="p-3 rounded-xl border border-outline-variant/25 bg-surface-container-low/70 space-y-1"
                        >
                          <div className="font-bold text-on-surface truncate">{cls.name}</div>
                          <div className="text-[11px] text-on-surface-variant">
                            {cls.screeningMethod === 'written_exam'
                              ? 'Written Test'
                              : cls.screeningMethod === 'lottery'
                              ? 'Digital Lottery'
                              : 'Direct Intake'}
                          </div>
                          <div className="font-mono font-bold tabular-nums text-primary-container">
                            {fee > 0 ? `৳${fee.toLocaleString()}` : '৳0'}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPortalMode('re-admission')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  Promoted Student Re-Admission
                </button>
                <Link
                  href="/notices"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-bold"
                >
                  View Admission Circulars
                </Link>
              </div>
            </div>
          ) : !cmsConfig.isAdmissionOpen ? (
            <div className="rounded-3xl bg-white border border-outline-variant/25 p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                <CalendarX2 className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-bold text-on-surface">
                New Student Admission Intake Is Currently Paused
              </h2>
              <p className="text-sm text-on-surface-variant max-w-xl mx-auto">
                Online new admission applications are currently paused between academic intake windows. Existing promoted students may use the{' '}
                <strong>Re-admission (Promoted)</strong> tab above.
              </p>
              <div className="pt-2">
                <Link
                  href="/notices"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-bold"
                >
                  View Admission Circulars
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Class Availability & Fee Strip */}
              <div className="rounded-2xl bg-white border border-outline-variant/25 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-on-surface flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-primary-container" />
                    Open Classes &amp; Admission Fee Schedule
                  </div>
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    {openNewClasses.length} / {effectiveClasses.length} classes open
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  {effectiveClasses.map((cls) => {
                    const isOpen =
                      intakeAnn?.status === 'Open' && intakeAnn.openNewClasses.length > 0
                        ? intakeAnn.openNewClasses.includes(cls.name) &&
                          cls.openForNewAdmission !== false
                        : cls.openForNewAdmission !== false;
                    const fee = cls.newAdmissionFee ?? cls.admissionFee ?? 0;
                    return (
                      <div
                        key={cls.id}
                        className={`p-2.5 rounded-xl border ${
                          isOpen
                            ? 'bg-surface-container-low border-outline-variant/25'
                            : 'bg-surface-container/50 border-outline-variant/20 opacity-60'
                        }`}
                      >
                        <div className="font-bold text-on-surface truncate flex items-center justify-between gap-1">
                          <span className="truncate">{cls.name}</span>
                          {cls.screeningMethod === 'written_exam' && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold shrink-0">
                              Written Test
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between mt-1 text-[11px]">
                          <span className={isOpen ? 'text-emerald-800 font-semibold' : 'text-on-surface-variant'}>
                            {isOpen ? 'Open' : 'Closed'}
                          </span>
                          <span className="font-mono font-bold tabular-nums">
                            {fee > 0 ? `৳${fee.toLocaleString()}` : '৳0'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Post-Submission Confirmation Screen OR Unified Student Schema Form */}
              {submittedApplicationResult ? (
                <div className="rounded-3xl bg-white border border-emerald-200 shadow-sm p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-outline-variant/20 pb-5">
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          Application Submitted &amp; Recorded
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-on-surface">
                          {admissionFormConfig.postSubmitInstructions?.headline ||
                            'Application Submitted Successfully!'}
                        </h2>
                        <p className="text-xs text-on-surface-variant">
                          Applicant <strong>{submittedApplicationResult.application.applicantName}</strong> &bull; Class{' '}
                          <strong>{submittedApplicationResult.application.grade}</strong> &bull; Session{' '}
                          <strong className="font-mono tabular-nums">
                            {submittedApplicationResult.application.targetAcademicYear}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/30 flex items-center gap-3 shrink-0">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                          Your Application ID
                        </span>
                        <span className="text-lg font-extrabold font-mono tabular-nums text-primary-container">
                          {submittedApplicationResult.application.applicationCode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(
                            submittedApplicationResult.application.applicationCode
                          );
                          setCopiedAppCode(true);
                          setTimeout(() => setCopiedAppCode(false), 2000);
                        }}
                        className="p-2 rounded-xl bg-white border border-outline-variant/30 hover:bg-surface-container text-on-surface cursor-pointer"
                        title="Copy Application ID"
                      >
                        {copiedAppCode ? (
                          <Check className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Admin-Editable Next Steps & Payment/Admit Instructions */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/25 space-y-1.5">
                      <div className="font-bold text-on-surface">1. Fee Status &amp; Cash Counter</div>
                      <div className="text-on-surface-variant">
                        Fee:{' '}
                        <strong className="font-mono tabular-nums text-on-surface">
                          ৳{(submittedApplicationResult.application.paymentSummary?.feeAmount ?? 0).toLocaleString()}
                        </strong>{' '}
                        &bull; Status:{' '}
                        <strong className="text-on-surface">
                          {submittedApplicationResult.application.paymentSummary?.paymentStatus || 'Recorded'}
                        </strong>
                      </div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">
                        {admissionFormConfig.postSubmitInstructions?.cashCounterSteps}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/25 space-y-1.5">
                      <div className="font-bold text-on-surface">2. Online MFS Verification</div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">
                        {admissionFormConfig.postSubmitInstructions?.mfsVerificationSteps}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/25 space-y-1.5">
                      <div className="font-bold text-on-surface">3. Admit Card &amp; Helpline</div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">
                        {admissionFormConfig.postSubmitInstructions?.admitDownloadNote}
                      </p>
                      {admissionFormConfig.postSubmitInstructions?.helplineText && (
                        <div className="pt-1 font-mono text-[11px] font-semibold text-primary-container">
                          {admissionFormConfig.postSubmitInstructions.helplineText}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Primary Print & Navigation Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/20">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSlipModal(submittedApplicationResult)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold shadow-xs cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        Print A4 Application Slip
                      </button>
                      {(submittedApplicationResult.invoice ||
                        (submittedApplicationResult.application.paymentSummary?.feeAmount || 0) > 0) && (
                        <button
                          type="button"
                          onClick={() => setReceiptModal(submittedApplicationResult)}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-bold cursor-pointer"
                        >
                          <Receipt className="w-4 h-4" />
                          Print Dual-Copy Payment Receipt
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAdmitLookupCode(submittedApplicationResult.application.applicationCode);
                          setPortalMode('admit-card');
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold cursor-pointer"
                      >
                        <Award className="w-4 h-4" />
                        Download Admit Card Later
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedApplicationResult(null);
                        setFormResetCounter((c) => c + 1);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-outline-variant/40 hover:bg-surface-container-low text-on-surface text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Submit Another Application
                    </button>
                  </div>
                </div>
              ) : (
                <StudentSchemaAdmissionForm
                  key={`new-admission-form-${formResetCounter}`}
                  mode="new"
                  actor="public"
                  academicClasses={effectiveClasses.map((c) =>
                    intakeAnn?.status === 'Open' && intakeAnn.openNewClasses.length > 0
                      ? {
                          ...c,
                          openForNewAdmission:
                            intakeAnn.openNewClasses.includes(c.name) &&
                            c.openForNewAdmission !== false,
                        }
                      : c
                  )}
                  subjects={subjects}
                  instituteRules={instituteRules}
                  admissionFormConfig={admissionFormConfig}
                  mfsConfig={mfsConfig}
                  onSuccess={(res) => {
                    void refreshFromServer();
                    setSubmittedApplicationResult({
                      application: res.application,
                      invoice: res.invoice,
                    });
                    setSlipModal({
                      application: res.application,
                      invoice: res.invoice,
                    });
                    if (typeof window !== 'undefined') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                />
              )}
            </>
          )}
        </section>
      )}

      {/* MODE 2: RE-ADMISSION (PROMOTED STUDENTS) */}
      {portalMode === 're-admission' && (
        <section className="space-y-6 no-print">
          <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-emerald-950">
            <div>
              <div className="font-bold">1. Verify Promoted Record</div>
              <p className="text-[11px] opacity-90 mt-0.5">
                Lookup using Previous Class, Previous Roll, and Date of Birth or permanent Student ID. Your Student ID stays unchanged across classes.
              </p>
            </div>
            <div>
              <div className="font-bold">2. Generate Form &amp; Payment Slip</div>
              <p className="text-[11px] opacity-90 mt-0.5">
                Review your promoted class details and generate your printable A4 Re-admission Form &amp; Office Cash Payment Slip.
              </p>
            </div>
            <div>
              <div className="font-bold">3. Pay Fees &amp; Submit at School Counter</div>
              <p className="text-[11px] opacity-90 mt-0.5">
                Bring the printed Re-admission Form &amp; Cash Slip to the school office counter to pay fees and finalize enrollment.
              </p>
            </div>
          </div>

          {/* Step 1: Verified Promoted Student Lookup */}
          <form
            onSubmit={handleReAdmissionLookup}
            className="rounded-3xl bg-white border border-outline-variant/25 p-6 sm:p-8 space-y-5 shadow-xs"
          >
            <div className="border-b border-outline-variant/20 pb-3">
              <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-primary-container" />
                Promoted Student Verification &amp; Re-Admission Lookup
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Enter your previous Academic Year, Previous Class, and Previous Roll Number along with Date of Birth or Student ID to load your pre-filled Re-admission Form &amp; Payment Slip.
              </p>
            </div>

            {lookupError && (
              <div className="p-3.5 rounded-xl bg-error-container border border-error/30 text-on-error-container text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{lookupError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 text-xs items-end">
              <div>
                <label className="block font-semibold text-on-surface mb-1">
                  Previous Academic Year *
                </label>
                <select
                  value={prevYear}
                  onChange={(e) => setPrevYear(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold tabular-nums"
                >
                  {!availableSessions.some((s) => s.year === prevYear) && prevYear && (
                    <option value={prevYear}>{prevYear}</option>
                  )}
                  {availableSessions.map((sess) => (
                    <option key={sess.year} value={sess.year}>
                      {sess.year}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-on-surface mb-1">Previous Class *</label>
                <select
                  value={prevClass}
                  onChange={(e) => setPrevClass(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-semibold"
                >
                  {effectiveClasses.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-on-surface mb-1">Previous Roll No. *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={prevRoll}
                  onChange={(e) => setPrevRoll(e.target.value)}
                  placeholder="e.g. 1"
                  className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold tabular-nums"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-on-surface">
                    {verifyBy === 'dob' ? 'Date of Birth *' : 'Student System ID *'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setVerifyBy(verifyBy === 'dob' ? 'systemId' : 'dob')}
                    className="text-[11px] font-bold text-primary-container hover:underline cursor-pointer"
                  >
                    Use {verifyBy === 'dob' ? 'Student ID' : 'DOB'}
                  </button>
                </div>
                {verifyBy === 'dob' ? (
                  <input
                    type="text"
                    required
                    value={verifyDob}
                    onChange={(e) => setVerifyDob(autoFormatDDMMYYYYInput(e.target.value))}
                    placeholder="DD/MM/YYYY"
                    className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono tabular-nums"
                  />
                ) : (
                  <input
                    type="text"
                    required
                    value={verifySystemId}
                    onChange={(e) => setVerifySystemId(e.target.value.toUpperCase())}
                    placeholder="e.g. AG260001"
                    className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono uppercase"
                  />
                )}
              </div>

              <div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  {lookupLoading ? 'Checking...' : 'Check Promotion'}
                </button>
              </div>
            </div>
          </form>

          {/* Lookup Result Panel */}
          {lookupResult && !lookupResult.eligible && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 space-y-2 text-xs text-amber-950">
              <div className="font-bold text-sm">
                Promotion Not Queued for Re-Admission Yet
              </div>
              <p>
                Student <strong>{lookupResult.studentSummary?.fullName}</strong> (Class{' '}
                <strong>{lookupResult.studentSummary?.className}</strong>, Roll{' '}
                <strong className="font-mono">#{lookupResult.studentSummary?.rollNumber}</strong>) is not currently marked as{' '}
                <strong>Pending Re-admission</strong>. {lookupResult.error}
              </p>
            </div>
          )}

          {lookupResult?.eligible && lookupResult.reAdmissionState && lookupResult.prefill && (
            <div className="rounded-3xl bg-white border border-emerald-200 p-6 space-y-4 shadow-xs text-xs">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {lookupResult.reAdmissionState.status}
                  </span>
                  <h3 className="text-lg font-bold text-on-surface">
                    {lookupResult.prefill.fullName}{' '}
                    <span className="font-mono text-xs text-on-surface-variant">
                      ({lookupResult.prefill.systemId})
                    </span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-on-surface-variant">
                    <span>
                      {lookupResult.reAdmissionState.sourceAcademicYear} &bull;{' '}
                      <strong>{lookupResult.reAdmissionState.sourceClassName}</strong> (Roll #
                      {lookupResult.reAdmissionState.sourceRollNumber})
                    </span>
                    <ArrowRight className="w-4 h-4 text-emerald-700" />
                    <span className="text-emerald-900 font-bold">
                      {lookupResult.reAdmissionState.targetAcademicYear} &bull;{' '}
                      {lookupResult.reAdmissionState.targetClassName} (
                      {formatGroupSectionDisplay(
                        lookupResult.reAdmissionState.targetGroup,
                        lookupResult.reAdmissionState.targetSectionName
                      )}
                      ) &bull; New Roll #{lookupResult.reAdmissionState.targetRollNumber}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <div className="px-4 py-2 rounded-xl bg-surface-container-low border border-outline-variant/25 text-right">
                    <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                      Re-admission Fee
                    </span>
                    <span className="text-base font-bold font-mono tabular-nums text-primary-container">
                      {lookupResult.intake && lookupResult.intake.feeAmount > 0
                        ? `৳${lookupResult.intake.feeAmount.toLocaleString()}`
                        : 'Waived / Free'}
                    </span>
                  </div>

                  {lookupResult.reAdmissionState.status === 'Pending Re-admission' &&
                    lookupResult.intake?.open !== false && (
                      <button
                        type="button"
                        onClick={() => setShowReAdmissionForm(true)}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold shadow-sm cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" />
                        Re-admission to {lookupResult.reAdmissionState.targetClassName}
                      </button>
                    )}

                  {lookupResult.existingApplication && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSlipModal({
                            application: lookupResult.existingApplication!,
                            invoice: lookupResult.existingInvoice || null,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-secondary text-on-secondary text-xs font-bold cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        Print Re-admission Slip
                      </button>
                      {(lookupResult.existingInvoice ||
                        (lookupResult.existingApplication.paymentSummary?.feeAmount || 0) > 0) && (
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              application: lookupResult.existingApplication!,
                              invoice: lookupResult.existingInvoice || null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold cursor-pointer"
                        >
                          <Receipt className="w-4 h-4" />
                          Dual-Copy Receipt
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {lookupResult.intake?.open === false && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  Online Re-admission window for {lookupResult.reAdmissionState.targetClassName} is currently closed. Please visit the Institute Office.
                </div>
              )}
            </div>
          )}

          {/* Step 2: Pre-Filled Unified Re-Admission Form */}
          {showReAdmissionForm &&
            lookupResult?.eligible &&
            lookupResult.prefill &&
            lookupResult.reAdmissionState && (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-2">
                  <h3 className="text-base font-bold text-on-surface">
                    Complete Re-Admission Form ({lookupResult.reAdmissionState.targetAcademicYear})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowReAdmissionForm(false)}
                    className="text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    Hide Form
                  </button>
                </div>

                <StudentSchemaAdmissionForm
                  mode="re-admission"
                  actor="public"
                  academicClasses={effectiveClasses}
                  subjects={subjects}
                  instituteRules={instituteRules}
                  admissionFormConfig={admissionFormConfig}
                  mfsConfig={mfsConfig}
                  prefillStudent={lookupResult.prefill}
                  reAdmissionContext={lookupResult.reAdmissionState}
                  linkedStudentId={lookupResult.prefill.id}
                  onSuccess={(res) => {
                    void refreshFromServer();
                    setShowReAdmissionForm(false);
                    setLookupResult((prev) =>
                      prev
                        ? {
                            ...prev,
                            reAdmissionState: {
                              ...prev.reAdmissionState!,
                              status: 'Submitted',
                              applicationId: res.application.id,
                            },
                            existingApplication: res.application,
                            existingInvoice: res.invoice,
                          }
                        : null
                    );
                    setSlipModal({
                      application: res.application,
                      invoice: res.invoice,
                    });
                  }}
                />
              </div>
            )}
        </section>
      )}

      {/* MODE 3: DOWNLOAD ADMIT CARD BY APPLICATION ID */}
      {portalMode === 'admit-card' && (
        <section className="space-y-6 no-print">
          <form
            onSubmit={handleAdmitCardLookup}
            className="rounded-3xl bg-white border border-outline-variant/25 p-6 sm:p-8 space-y-5 shadow-xs"
          >
            <div className="border-b border-outline-variant/20 pb-3">
              <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
                <Award className="w-5 h-5 text-primary-container" />
                Download Admission Test Admit Card (By Application ID)
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Enter your Application ID (e.g. APP-8901) along with your Guardian Mobile Number or Date of Birth to verify ownership. Once your admission test fee is paid or verified, your Admit Card and Test Roll will download immediately.
              </p>
            </div>

            {admitLookupError && (
              <div className="p-3.5 rounded-xl bg-error-container border border-error/30 text-on-error-container text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{admitLookupError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end text-xs">
              <div className="flex-1 max-w-xs">
                <label className="block font-semibold text-on-surface mb-1">
                  Application ID / Code *
                </label>
                <input
                  type="text"
                  required
                  value={admitLookupCode}
                  onChange={(e) => setAdmitLookupCode(e.target.value.toUpperCase())}
                  placeholder="e.g. APP-8901"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold uppercase"
                />
              </div>
              <div className="flex-1 max-w-xs">
                <label className="block font-semibold text-on-surface mb-1">
                  Guardian Mobile or Date of Birth *
                </label>
                <input
                  type="text"
                  required
                  value={admitLookupVerifier}
                  onChange={(e) => setAdmitLookupVerifier(e.target.value)}
                  placeholder="01XXXXXXXXX or DD/MM/YYYY"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={admitLookupLoading}
                className="px-6 py-2.5 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                {admitLookupLoading ? 'Verifying...' : 'Verify Payment & Get Admit Card'}
              </button>
            </div>
          </form>

          {admitLookupResult && (
            <div
              className={`rounded-3xl p-6 border text-xs flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs ${
                admitLookupResult.admitCardEligible
                  ? 'bg-white border-emerald-300'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-sm text-primary-container">
                    {admitLookupResult.application.applicationCode}
                  </span>
                  <span className="font-bold text-on-surface">
                    {admitLookupResult.application.applicantName}
                  </span>
                  <span className="text-on-surface-variant">
                    &bull; {admitLookupResult.application.grade}
                  </span>
                </div>
                {admitLookupResult.admitCardEligible ? (
                  <p className="text-emerald-900 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Fee Payment Verified &bull; Test Roll:{' '}
                    <span className="font-mono font-bold">
                      {admitLookupResult.application.testRollNumber}
                    </span>
                  </p>
                ) : (
                  <p className="font-semibold flex items-center gap-1.5 text-amber-900">
                    <Lock className="w-4 h-4 shrink-0" />
                    {admitLookupResult.paymentBlockedReason ||
                      'Admit Card is locked until fee payment is confirmed by the office counter.'}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {admitLookupResult.admitCardEligible ? (
                  <button
                    type="button"
                    onClick={() => setAdmitCardApp(admitLookupResult.application)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Open &amp; Print Admit Card
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPortalMode('track');
                      setTrackCode(admitLookupResult.application.applicationCode);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-900 text-white text-xs font-bold cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    Print Counter Payment Slip (Track Mode)
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* MODE 4: TRACK & PRINT SLIP (2-PATH: NEW ADMISSION & RE-ADMISSION) */}
      {portalMode === 'track' && (
        <section className="space-y-6 no-print">
          <div className="rounded-3xl bg-white border border-outline-variant/25 p-6 sm:p-8 space-y-5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-outline-variant/20 pb-4">
              <div>
                <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
                  <FileSearch className="w-5 h-5 text-primary-container" />
                  Track &amp; Print Official Slip / Receipt
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Choose New Admission (by Intake Year, Class &amp; Application ID) or Re-Admission (by Previous Session, Class, Roll &amp; Student ID).
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-surface-container p-1 text-xs font-bold shrink-0">
                <button
                  type="button"
                  onClick={() => setTrackPath('new')}
                  className={`px-4 py-2 rounded-lg cursor-pointer transition-colors ${
                    trackPath === 'new'
                      ? 'bg-primary-container text-on-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  New Admission Applicant
                </button>
                <button
                  type="button"
                  onClick={() => setTrackPath('re-admission')}
                  className={`px-4 py-2 rounded-lg cursor-pointer transition-colors ${
                    trackPath === 're-admission'
                      ? 'bg-primary-container text-on-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Re-Admission Student
                </button>
              </div>
            </div>

            {trackPath === 'new' ? (
              <form onSubmit={handleTrackLookup} className="space-y-4">
                {trackError && (
                  <div className="p-3.5 rounded-xl bg-error-container border border-error/30 text-on-error-container text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{trackError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 text-xs items-end">
                  <div>
                    <label className="block font-semibold text-on-surface mb-1">Intake Year</label>
                    <select
                      value={trackIntakeYear}
                      onChange={(e) => setTrackIntakeYear(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold tabular-nums"
                    >
                      <option value="ALL">All Sessions</option>
                      {availableSessions.map((s) => (
                        <option key={s.year} value={s.year}>
                          {s.year}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">Applying Class</label>
                    <select
                      value={trackClass}
                      onChange={(e) => setTrackClass(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-semibold"
                    >
                      <option value="ALL">All Classes</option>
                      {effectiveClasses.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Application ID *
                    </label>
                    <input
                      type="text"
                      required
                      value={trackCode}
                      onChange={(e) => setTrackCode(e.target.value.toUpperCase())}
                      placeholder="e.g. APP-8901"
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold uppercase"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Registered Mobile
                    </label>
                    <input
                      type="tel"
                      value={trackPhone}
                      onChange={(e) => setTrackPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Or Date of Birth
                    </label>
                    <input
                      type="text"
                      value={trackDob}
                      onChange={(e) => setTrackDob(autoFormatDDMMYYYYInput(e.target.value))}
                      placeholder="DD/MM/YYYY"
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <button
                      type="submit"
                      disabled={trackLoading}
                      className="w-full py-2.5 px-4 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Search className="w-4 h-4" />
                      {trackLoading ? 'Finding...' : 'Find Application'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleTrackReAdmissionLookup} className="space-y-4">
                {trackReError && (
                  <div className="p-3.5 rounded-xl bg-error-container border border-error/30 text-on-error-container text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{trackReError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 text-xs items-end">
                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Previous Academic Year *
                    </label>
                    <select
                      value={trackRePrevYear}
                      onChange={(e) => setTrackRePrevYear(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold tabular-nums"
                    >
                      {!availableSessions.some((s) => s.year === trackRePrevYear) && trackRePrevYear && (
                        <option value={trackRePrevYear}>{trackRePrevYear}</option>
                      )}
                      {availableSessions.map((s) => (
                        <option key={s.year} value={s.year}>
                          {s.year}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Previous Class *
                    </label>
                    <select
                      value={trackRePrevClass}
                      onChange={(e) => setTrackRePrevClass(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-semibold"
                    >
                      {effectiveClasses.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Previous Roll
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={trackRePrevRoll}
                      onChange={(e) => setTrackRePrevRoll(e.target.value)}
                      placeholder="e.g. 1"
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono font-bold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Student System ID *
                    </label>
                    <input
                      type="text"
                      value={trackReSystemId}
                      onChange={(e) => setTrackReSystemId(e.target.value.toUpperCase())}
                      placeholder="e.g. AG260001"
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-on-surface mb-1">
                      Or Date of Birth
                    </label>
                    <input
                      type="text"
                      value={trackReDob}
                      onChange={(e) => setTrackReDob(autoFormatDDMMYYYYInput(e.target.value))}
                      placeholder="DD/MM/YYYY"
                      className="w-full px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <button
                      type="submit"
                      disabled={trackReLoading}
                      className="w-full py-2.5 px-4 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Search className="w-4 h-4" />
                      {trackReLoading ? 'Locating...' : 'Find Re-Admission'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Track Path 1 Results */}
          {trackPath === 'new' && trackedResult && (
            <div className="space-y-4">
              {trackedResult.application.meritPublished && (
                <div
                  className={`rounded-2xl p-5 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    trackedResult.application.selectionStatus === 'selected' ||
                    trackedResult.application.status === 'Admitted'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : trackedResult.application.selectionStatus === 'waiting'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-surface-container-low border-outline-variant/40 text-on-surface'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-extrabold text-sm">
                      <Award className="w-5 h-5 shrink-0" />
                      {trackedResult.application.selectionStatus === 'selected' ||
                      trackedResult.application.status === 'Admitted'
                        ? `SELECTED FOR ADMISSION — MERIT RANK #${trackedResult.application.meritRank || 'Top'}`
                        : trackedResult.application.selectionStatus === 'waiting'
                        ? `WAITING LIST CANDIDATE — POSITION #${trackedResult.application.waitingRank || '1'}`
                        : 'ADMISSION TEST RESULT PUBLISHED — NOT IN MERIT LIST'}
                    </div>
                    <p className="text-xs opacity-90">
                      {trackedResult.application.totalScore !== undefined && (
                        <span>
                          Admission Test Score: <strong className="font-mono">{trackedResult.application.totalScore}</strong>{' '}
                          {trackedResult.application.writtenScore !== undefined &&
                            `(Written: ${trackedResult.application.writtenScore}${
                              trackedResult.application.vivaScore
                                ? `, Viva: ${trackedResult.application.vivaScore}`
                                : ''
                            })`}{' '}
                          &bull;{' '}
                        </span>
                      )}
                      {trackedResult.application.selectionStatus === 'selected'
                        ? 'Your selection is confirmed. Please print your Application Slip & Money Receipt and complete admission verification at the institute office.'
                        : trackedResult.application.selectionStatus === 'waiting'
                        ? 'Please check notice board updates for waiting-list migration dates.'
                        : 'Thank you for appearing in the admission test.'}
                    </p>
                  </div>
                  {trackedResult.application.testRollNumber && (
                    <div className="px-3.5 py-2 rounded-xl bg-white/80 border border-current/20 shrink-0 text-center">
                      <span className="text-[10px] uppercase font-bold block opacity-75">Test Roll</span>
                      <span className="font-mono font-extrabold text-sm">
                        {trackedResult.application.testRollNumber}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-3xl bg-white border border-outline-variant/25 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-primary-container text-sm">
                      {trackedResult.application.applicationCode}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface-container font-bold">
                      {trackedResult.application.applicationType === 're-admission'
                        ? 'Re-admission'
                        : 'New Admission'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 font-bold border border-emerald-200">
                      {trackedResult.application.status}
                    </span>
                    {trackedResult.application.testRollNumber && (
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-mono font-bold border border-indigo-200">
                        Test Roll: {trackedResult.application.testRollNumber}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-on-surface">
                    {trackedResult.application.applicantName}
                  </h3>
                  <p className="text-on-surface-variant">
                    Class: <strong>{trackedResult.application.assignedClass || trackedResult.application.grade}</strong>{' '}
                    &bull; Year:{' '}
                    <strong className="font-mono">
                      {trackedResult.application.targetAcademicYear || 'Current'}
                    </strong>{' '}
                    &bull; Payment:{' '}
                    <strong>
                      {trackedResult.invoice?.status ||
                        trackedResult.application.paymentSummary?.paymentStatus ||
                        'Recorded'}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(() => {
                    const feeAmt =
                      trackedResult.application.paymentSummary?.feeAmount ??
                      trackedResult.invoice?.totalPayable ??
                      0;
                    const pStatus =
                      trackedResult.invoice?.status === 'Paid'
                        ? 'Paid'
                        : trackedResult.application.paymentSummary?.paymentStatus;
                    const isPaid =
                      feeAmt <= 0 ||
                      pStatus === 'Paid' ||
                      pStatus === 'Not Required' ||
                      trackedResult.application.paymentSummary?.paymentChannel === 'Waived';
                    const isWrittenClass = effectiveClasses.some(
                      (c) =>
                        c.name === trackedResult.application.grade &&
                        c.screeningMethod === 'written_exam'
                    );
                    const hasExamAdmit =
                      trackedResult.application.applicationType !== 're-admission' &&
                      (trackedResult.application.admitCardIssued ||
                        Boolean(trackedResult.application.testRollNumber) ||
                        isWrittenClass);

                    if (!hasExamAdmit) return null;

                    if (isPaid && (trackedResult.application.admitCardIssued || trackedResult.application.testRollNumber)) {
                      return (
                        <button
                          type="button"
                          onClick={() => setAdmitCardApp(trackedResult.application)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <Award className="w-4 h-4" />
                          Download Admit Card
                        </button>
                      );
                    }

                    return (
                      <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-semibold">
                        <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>
                          {!isPaid
                            ? 'Pay Fee at Counter to Unlock Admit Card'
                            : 'Admit Card Scheduling Pending'}
                        </span>
                      </div>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setSlipModal(trackedResult)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    Print A4 Slip
                  </button>
                  {(trackedResult.invoice ||
                    (trackedResult.application.paymentSummary?.feeAmount || 0) > 0) && (
                    <button
                      type="button"
                      onClick={() => setReceiptModal(trackedResult)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-bold cursor-pointer"
                    >
                      <Receipt className="w-4 h-4" />
                      Print Dual-Copy Receipt
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Track Path 2 Results: Re-Admission */}
          {trackPath === 're-admission' && trackReResult && (
            !trackReResult.eligible ? (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 text-xs text-amber-950">
                <div className="font-bold text-sm mb-1">Not Marked for Re-Admission Yet</div>
                <p>
                  {trackReResult.studentSummary?.fullName} ({trackReResult.studentSummary?.className}, Roll #
                  {trackReResult.studentSummary?.rollNumber}) — {trackReResult.error}
                </p>
              </div>
            ) : trackReResult.prefill && trackReResult.reAdmissionState ? (
              <div className="rounded-3xl bg-white border border-emerald-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                      {trackReResult.reAdmissionState.status}
                    </span>
                    {trackReResult.existingApplication && (
                      <span className="font-mono font-bold text-primary-container">
                        {trackReResult.existingApplication.applicationCode}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-on-surface">
                    {trackReResult.prefill.fullName}{' '}
                    <span className="font-mono text-xs text-on-surface-variant">
                      ({trackReResult.prefill.systemId})
                    </span>
                  </h3>
                  <p className="text-on-surface-variant">
                    Promoted from <strong>{trackReResult.reAdmissionState.sourceClassName}</strong> (Roll #
                    {trackReResult.reAdmissionState.sourceRollNumber},{' '}
                    {trackReResult.reAdmissionState.sourceAcademicYear}) &rarr;{' '}
                    <strong className="text-emerald-900">
                      {trackReResult.reAdmissionState.targetClassName} ({trackReResult.reAdmissionState.targetAcademicYear})
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {trackReResult.existingApplication ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSlipModal({
                            application: trackReResult.existingApplication!,
                            invoice: trackReResult.existingInvoice || null,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        Print Re-Admission Form &amp; Slip
                      </button>
                      {(trackReResult.existingInvoice ||
                        (trackReResult.existingApplication.paymentSummary?.feeAmount || 0) > 0) && (
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              application: trackReResult.existingApplication!,
                              invoice: trackReResult.existingInvoice || null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-secondary text-on-secondary text-xs font-bold cursor-pointer"
                        >
                          <Receipt className="w-4 h-4" />
                          Dual-Copy Receipt
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPrevYear(trackRePrevYear);
                        setPrevClass(trackRePrevClass);
                        setPrevRoll(
                          trackRePrevRoll ||
                            String(trackReResult.reAdmissionState?.sourceRollNumber || '')
                        );
                        setVerifyBy('systemId');
                        setVerifySystemId(trackReResult.prefill?.systemId || trackReSystemId);
                        setLookupResult(trackReResult);
                        setShowReAdmissionForm(true);
                        setPortalMode('re-admission');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4" />
                      Generate Re-Admission Form &amp; Cash Slip
                    </button>
                  )}
                </div>
              </div>
            ) : null
          )}
        </section>
      )}

      {/* A4 APPLICATION SLIP MODAL */}
      {slipModal && (
        <AdmissionApplicationSlipModal
          cmsConfig={cmsConfig}
          admissionFormConfig={admissionFormConfig}
          application={slipModal.application}
          invoice={slipModal.invoice}
          onClose={() => setSlipModal(null)}
          onOpenReceipt={() => {
            setReceiptModal(slipModal);
            setSlipModal(null);
          }}
        />
      )}

      {/* DUAL-COPY A4 RECEIPT MODAL */}
      {receiptModal && (
        <DualCopyPaymentReceiptModal
          cmsConfig={cmsConfig}
          admissionFormConfig={admissionFormConfig}
          invoice={receiptModal.invoice}
          application={receiptModal.application}
          onClose={() => setReceiptModal(null)}
          onViewSlip={() => {
            setSlipModal(receiptModal);
            setReceiptModal(null);
          }}
        />
      )}

      {/* ADMISSION TEST ADMIT CARD MODAL */}
      {admitCardApp && (
        <AdmissionAdmitCardModal
          application={admitCardApp}
          cmsConfig={cmsConfig}
          admissionFormConfig={admissionFormConfig}
          classObj={
            effectiveClasses.find(
              (c) =>
                c.name === admitCardApp.grade &&
                (!admitCardApp.targetAcademicYear || c.activeCycle === admitCardApp.targetAcademicYear)
            ) || effectiveClasses.find((c) => c.name === admitCardApp.grade)
          }
          onClose={() => setAdmitCardApp(null)}
        />
      )}
    </div>
  );
}

export default function AdmissionsPage() {
  return (
    <PublicShell activePath="/admissions">
      <AdmissionsContent />
    </PublicShell>
  );
}
