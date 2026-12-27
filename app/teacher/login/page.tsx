'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useERPStore } from '@/lib/store';
import { resolveBrandCrestUrl } from '@/lib/branding';
import { PWAInstallButton } from '@/components/common/PWAInstallButton';
import BrandCrest from '@/components/common/BrandCrest';

const REMEMBERED_TEACHER_KEY = 'erp_teacher_remembered_id_v1';

export default function TeacherLoginPage() {
  const router = useRouter();
  const { state, isHydrated, authSession, refreshFromServer } = useERPStore();
  const { cmsConfig } = state;
  const brandCrestUrl = resolveBrandCrestUrl(cmsConfig);
  const teacherAppTitle = `${cmsConfig.schoolName?.trim() || 'School'} — Teacher Portal`;

  const [teacherIdentifier, setTeacherIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isHydrated && authSession?.portal === 'teacher') {
      router.replace('/teacher/dashboard');
    }
  }, [isHydrated, authSession?.portal, router]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(REMEMBERED_TEACHER_KEY);
      if (saved) {
        setTeacherIdentifier(saved);
        setRememberMe(true);
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  const handleTeacherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      if (typeof window !== 'undefined') {
        try {
          if (rememberMe && teacherIdentifier.trim()) {
            localStorage.setItem(REMEMBERED_TEACHER_KEY, teacherIdentifier.trim());
          } else {
            localStorage.removeItem(REMEMBERED_TEACHER_KEY);
          }
        } catch {
          // ignore storage failure
        }
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          portal: 'teacher',
          identifier: teacherIdentifier.trim(),
          password,
          rememberMe,
        }),
      });
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      if (rawText && !rawText.trim().startsWith('<')) {
        try {
          data = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          data = {};
        }
      }
      if (!res.ok) {
        setErrorMsg(
          (typeof data.error === 'string' && data.error) ||
            (rawText.trim().startsWith('<')
              ? `Server returned HTML (HTTP ${res.status}). Please retry in a moment.`
              : 'Incorrect faculty credentials.')
        );
        setLoading(false);
        return;
      }
      await refreshFromServer();
      router.push('/teacher/dashboard');
    } catch {
      setErrorMsg('Authentication request failed. Please check your connection.');
      setLoading(false);
    }
  };

  return (
    <div className="bg-background font-body-md text-on-surface antialiased selection:bg-secondary-fixed selection:text-on-secondary-fixed min-h-screen flex items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute -top-32 right-1/4 w-[500px] h-[500px] bg-secondary-fixed/20 rounded-full blur-[140px] pointer-events-none" />

      <div className="w-full max-w-md bg-surface-container-lowest/90 backdrop-blur-2xl rounded-3xl p-8 shadow-xl border border-outline-variant/30 space-y-5 relative z-10">
        <div className="flex flex-col items-center text-center">
          <BrandCrest
            crestUrl={brandCrestUrl}
            schoolName={cmsConfig.schoolName}
            className="h-12 w-auto object-contain mb-2"
            fallbackClassName="w-12 h-12 rounded-2xl bg-secondary/10 text-secondary flex items-center justify-center mb-2"
            fallbackIconClassName="w-6 h-6"
          />
          <h1 className="font-headline-sm text-xl font-bold text-on-surface tracking-tight">
            Teacher &amp; Staff Portal
          </h1>
          <span className="font-label-sm text-[11px] uppercase tracking-widest text-secondary font-semibold mt-1">
            {cmsConfig.schoolName}
          </span>
          <p className="text-xs text-on-surface-variant mt-1">
            Sign in with your Teacher / Staff ID (or Email) and 6-digit system PIN.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-error-container/50 text-on-error-container text-xs font-semibold flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleTeacherLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
              Teacher / Staff ID or Email *
            </label>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3.5 text-on-surface-variant text-[18px]">
                badge
              </span>
              <input
                type="text"
                required
                name="username"
                autoComplete="username"
                value={teacherIdentifier}
                onChange={(e) => {
                  setTeacherIdentifier(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm font-mono font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/25 focus:bg-white transition-all"
                placeholder="e.g. RHHSTID1 or faculty@institute.edu"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
              6-Digit PIN or Password *
            </label>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3.5 text-on-surface-variant text-[18px]">
                lock
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/25 focus:bg-white transition-all"
                placeholder="Enter 6-digit PIN or password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 text-on-surface-variant hover:text-on-surface cursor-pointer p-0.5 rounded-md hover:bg-surface-container transition-colors"
                aria-label="Toggle password visibility"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded text-secondary focus:ring-secondary border-outline-variant/50 cursor-pointer"
              />
              <span className="font-semibold text-on-surface-variant">Remember me on this device</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-secondary hover:bg-secondary/90 disabled:opacity-60 text-on-secondary font-label-md text-label-md font-bold shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <span className="material-symbols-outlined text-[18px] animate-spin">sync</span>
            ) : (
              <span className="material-symbols-outlined text-[18px]">login</span>
            )}
            <span>{loading ? 'Verifying Faculty Session...' : 'Login'}</span>
          </button>
        </form>

        <div className="pt-1 flex justify-center">
          <PWAInstallButton
            label="Install Teacher App"
            schoolName={teacherAppTitle}
            crestUrl={brandCrestUrl || undefined}
            className="w-full py-2.5 px-4 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-on-surface font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-start pt-2 text-xs">
          <Link
            href="/"
            className="text-on-surface-variant hover:text-secondary transition-colors font-medium inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[14px]">arrow_back</span>
            Public Home
          </Link>
        </div>
      </div>
    </div>
  );
}
