'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { DEFAULT_SITE_LOADER_CONFIG } from '@/lib/defaults';
import SiteLoaderStage from './SiteLoaderStage';

const EXCLUDED_PORTAL_PREFIXES = ['/custom/admin', '/student', '/teacher'];

function buildSessionKey(versionTag: string): string {
  return `erp_site_loader_seen_${versionTag}`;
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
  const { state } = useERPStore();
  const { cmsConfig } = state;

  const config = useMemo(
    () => ({
      ...DEFAULT_SITE_LOADER_CONFIG,
      ...(cmsConfig.siteLoader || {}),
    }),
    [cmsConfig.siteLoader]
  );

  const isPortalRoute = EXCLUDED_PORTAL_PREFIXES.some((prefix) => pathname.startsWith(prefix));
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
  const sessionKey = buildSessionKey(versionTag);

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

  const shouldDisplay =
    isClientHydrated &&
    !isPortalRoute &&
    config.enabled &&
    hasPlayableSource &&
    !dismissed &&
    !(config.frequency === 'session' && alreadySeenSession);

  const handleDismiss = useCallback(() => {
    try {
      if (config.frequency === 'session') {
        window.sessionStorage.setItem(sessionKey, '1');
      }
    } catch {
      // Ignore storage access restriction errors
    }
    setDismissed(true);
  }, [config.frequency, sessionKey]);

  useEffect(() => {
    if (!shouldDisplay) return;
    const rawMs = Math.max(500, Math.min(10000, Number(config.durationMs) || 3200));
    const effectiveMs = prefersReducedMotion ? Math.min(rawMs, 650) : rawMs;
    const timer = window.setTimeout(() => {
      try {
        if (config.frequency === 'session') {
          window.sessionStorage.setItem(sessionKey, '1');
        }
      } catch {
        // Ignore storage errors
      }
      setDismissed(true);
    }, effectiveMs);

    return () => window.clearTimeout(timer);
  }, [shouldDisplay, config.durationMs, config.frequency, sessionKey, prefersReducedMotion]);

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
