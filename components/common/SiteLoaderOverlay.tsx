'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { DEFAULT_SITE_LOADER_CONFIG } from '@/lib/defaults';
import SiteLoaderStage from './SiteLoaderStage';

const ALWAYS_EXCLUDED_PORTAL_PREFIXES = ['/custom/admin', '/student'];

function buildSessionKey(scope: 'public' | 'teacher', versionTag: string): string {
  return `erp_${scope}_loader_seen_${versionTag}`;
}

function subscribeReducedMotion(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function subscribeNoop(): () => void {
  return () => {};
}

export default function SiteLoaderOverlay() {
  const pathname = usePathname() || '/';
  const { state, isHydrated } = useERPStore();
  const { cmsConfig } = state;

  const config = useMemo(
    () => ({
      ...DEFAULT_SITE_LOADER_CONFIG,
      ...(cmsConfig.siteLoader || {}),
    }),
    [cmsConfig.siteLoader]
  );

  const isTeacherRoute = pathname.startsWith('/teacher');
  const isTeacherDashboard = pathname.startsWith('/teacher/dashboard');
  const isExcludedRoute =
    ALWAYS_EXCLUDED_PORTAL_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    (isTeacherRoute && config.enableOnTeacherPortal === false);

  const hasPlayableSource =
    config.mode === 'preset' ||
    (config.mode === 'custom-media' && Boolean(config.mediaUrl?.trim())) ||
    (config.mode === 'custom-html' && Boolean(config.customHtmlAssetVersion?.trim()));

  const versionTag =
    config.mode === 'preset'
      ? config.presetId
      : config.mode === 'custom-media'
      ? config.mediaUrl
      : config.customHtmlAssetVersion || 'custom';
  const sessionKey = buildSessionKey(isTeacherRoute ? 'teacher' : 'public', versionTag);

  const isClientHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const alreadySeenSession = useSyncExternalStore(
    subscribeNoop,
    () => {
      if (config.frequency !== 'session') return false;
      try {
        return window.sessionStorage.getItem(sessionKey) === '1';
      } catch {
        return false;
      }
    },
    () => false
  );

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );

  const [dismissed, setDismissed] = useState(false);
  const [minTimerElapsed, setMinTimerElapsed] = useState(false);
  const [failsafeElapsed, setFailsafeElapsed] = useState(false);

  const shouldShowIntro =
    isClientHydrated &&
    !isExcludedRoute &&
    config.enabled &&
    hasPlayableSource &&
    !dismissed &&
    !(config.frequency === 'session' && alreadySeenSession);

  // On Teacher Dashboard, hold splash screen during initial hydration until BOTH timer completes and data is hydrated (capped by failsafe)
  const waitingForTeacherHydration = isTeacherDashboard && !isHydrated && !failsafeElapsed;
  const shouldDisplay = shouldShowIntro && (!minTimerElapsed || waitingForTeacherHydration);

  const markSeenInSession = useCallback(() => {
    try {
      if (config.frequency === 'session') {
        window.sessionStorage.setItem(sessionKey, '1');
      }
    } catch {
      // Ignore storage access restriction errors
    }
  }, [config.frequency, sessionKey]);

  const handleDismiss = useCallback(() => {
    markSeenInSession();
    setDismissed(true);
  }, [markSeenInSession]);

  useEffect(() => {
    if (!shouldShowIntro) return;
    const rawMs = Math.max(500, Math.min(10000, Number(config.durationMs) || 3200));
    const effectiveMs = prefersReducedMotion ? Math.min(rawMs, 650) : rawMs;

    const minTimer = window.setTimeout(() => {
      setMinTimerElapsed(true);
      if (!isTeacherDashboard) {
        markSeenInSession();
        setDismissed(true);
      }
    }, effectiveMs);

    const failsafeTimer = isTeacherDashboard
      ? window.setTimeout(() => {
          setFailsafeElapsed(true);
        }, 9000)
      : null;

    return () => {
      window.clearTimeout(minTimer);
      if (failsafeTimer) window.clearTimeout(failsafeTimer);
    };
  }, [
    shouldShowIntro,
    config.durationMs,
    prefersReducedMotion,
    isTeacherDashboard,
    markSeenInSession,
  ]);

  useEffect(() => {
    if (!shouldShowIntro || !isTeacherDashboard || !minTimerElapsed) return;
    if (!isHydrated && !failsafeElapsed) return;
    const finishTimer = window.setTimeout(() => {
      markSeenInSession();
      setDismissed(true);
    }, 0);
    return () => window.clearTimeout(finishTimer);
  }, [
    shouldShowIntro,
    isTeacherDashboard,
    minTimerElapsed,
    isHydrated,
    failsafeElapsed,
    markSeenInSession,
  ]);

  return (
    <AnimatePresence>
      {shouldDisplay && (
        <motion.div
          key="site-loader-overlay"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.15 : 0.45, ease: 'easeOut' }}
          style={{ backgroundColor: config.backgroundColor || '#ffffff' }}
          className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Website Loading Intro"
        >
          <SiteLoaderStage
            config={config}
            crestUrl={cmsConfig.crestUrl}
            schoolName={cmsConfig.schoolName}
            playKey={versionTag}
          />
          <button
            type="button"
            onClick={handleDismiss}
            className="fixed bottom-6 right-6 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-900 border border-slate-300/80 shadow-sm text-xs font-semibold cursor-pointer transition-colors"
            aria-label="Skip loading intro"
          >
            <X className="w-3.5 h-3.5" />
            <span>Skip</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
