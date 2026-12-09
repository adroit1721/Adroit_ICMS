'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle } from 'lucide-react';
import BrandCrest from './BrandCrest';
import { extractSafeKeyframesCss } from '@/lib/loader-html-parser';
import type { ExtractedLoaderPayload, SiteLoaderConfig } from '@/lib/types';

export interface SiteLoaderStageProps {
  config: SiteLoaderConfig;
  crestUrl?: string;
  schoolName?: string;
  playKey?: number | string;
  inlinePreviewHtml?: string;
  inlineExtractedPayload?: ExtractedLoaderPayload | null;
  inlineLottieData?: Record<string, unknown> | null;
  compact?: boolean;
}

export function isDarkHexColor(hex: string): boolean {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 140;
}

function LottieCanvas({
  src,
  inlineData,
  widthPx,
  playKey,
}: {
  src: string;
  inlineData?: Record<string, unknown> | null;
  widthPx: number;
  playKey: number | string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failedSrc, setFailedSrc] = useState<string>('');
  const targetKey = `${src}::${String(playKey)}::${inlineData ? 'inline' : 'remote'}`;

  useEffect(() => {
    let cancelled = false;
    let anim: { destroy: () => void } | null = null;
    let rafId = 0;

    async function mountLottie() {
      let data: Record<string, unknown> | null = inlineData || null;
      if (!data && src) {
        const res = await fetch(src, { cache: 'force-cache' });
        if (!res.ok) throw new Error('Failed to fetch Lottie JSON');
        data = (await res.json()) as Record<string, unknown>;
      }
      if (!data || cancelled) return;

      const lottieModule = await import('lottie-web/build/player/lottie_light');
      const lottiePlayer = lottieModule.default;
      if (cancelled || !containerRef.current) return;

      rafId = window.requestAnimationFrame(() => {
        if (cancelled || !containerRef.current) return;
        containerRef.current.replaceChildren();
        anim = lottiePlayer.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData: data,
        });
      });
    }

    mountLottie().catch(() => {
      if (!cancelled) {
        setFailedSrc(targetKey);
      }
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (anim) anim.destroy();
    };
  }, [src, inlineData, targetKey]);

  if (failedSrc === targetKey) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 p-6 text-xs text-slate-500">
        <AlertCircle className="w-6 h-6 text-amber-500" />
        <span>Unable to render Lottie animation.</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ width: `${widthPx}px`, maxWidth: '82vw' }}
      className="aspect-square flex items-center justify-center"
      aria-label="Animated Lottie Loader"
    />
  );
}

function ExtractedLayersView({
  assetVersion,
  inlinePayload,
  widthPx,
  playKey,
}: {
  assetVersion?: string;
  inlinePayload?: ExtractedLoaderPayload | null;
  widthPx: number;
  playKey: number | string;
}) {
  const [fetchedPayload, setFetchedPayload] = useState<{
    version: string;
    payload: ExtractedLoaderPayload;
  } | null>(null);
  const [failedVersion, setFailedVersion] = useState<string>('');
  const styleRef = useRef<HTMLStyleElement>(null);

  useEffect(() => {
    if (inlinePayload || !assetVersion) return;
    let cancelled = false;
    fetch(`/api/branding/loader-asset?type=layers&v=${encodeURIComponent(assetVersion)}`, {
      cache: 'force-cache',
    })
      .then((res) => {
        if (!res.ok) throw new Error('Layer payload unavailable');
        return res.json() as Promise<ExtractedLoaderPayload>;
      })
      .then((data) => {
        if (!cancelled) {
          setFetchedPayload({ version: assetVersion, payload: data });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailedVersion(assetVersion);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [assetVersion, inlinePayload]);

  const activePayload = useMemo(() => {
    if (inlinePayload) return inlinePayload;
    if (fetchedPayload && fetchedPayload.version === assetVersion) {
      return fetchedPayload.payload;
    }
    return null;
  }, [inlinePayload, fetchedPayload, assetVersion]);

  const safeKeyframesCss = useMemo(
    () => extractSafeKeyframesCss(activePayload?.keyframesCss || ''),
    [activePayload?.keyframesCss]
  );

  useEffect(() => {
    if (styleRef.current) {
      styleRef.current.textContent = safeKeyframesCss;
    }
  }, [safeKeyframesCss]);

  const sortedLayers = useMemo(() => {
    if (!activePayload?.layers) return [];
    return [...activePayload.layers].sort((a, b) => a.zIndex - b.zIndex);
  }, [activePayload]);

  if (!activePayload) {
    if (assetVersion && failedVersion === assetVersion) {
      return (
        <div className="flex flex-col items-center gap-2 p-6 text-xs text-slate-500">
          <AlertCircle className="w-6 h-6 text-amber-500" />
          <span>Extracted layers unavailable for this HTML loader.</span>
        </div>
      );
    }
    return (
      <div
        style={{ width: `${widthPx}px`, maxWidth: '82vw' }}
        className="aspect-square flex items-center justify-center"
      />
    );
  }

  return (
    <>
      <style ref={styleRef} />
      <div
        key={`layers-${String(playKey)}`}
        style={{
          width: `${widthPx}px`,
          maxWidth: '84vw',
          aspectRatio: activePayload.aspectRatio || '1 / 1',
        }}
        className="relative isolate select-none pointer-events-none"
        role="img"
        aria-label="Extracted Animated Logo Layers"
      >
        {sortedLayers.map((layer) => (
          <img
            key={layer.id}
            src={layer.src}
            alt={layer.alt || ''}
            draggable={false}
            referrerPolicy="no-referrer"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              zIndex: layer.zIndex,
              transformOrigin: layer.transformOrigin,
              animation: layer.animation,
              opacity: layer.opacity,
              filter: layer.filter,
            }}
          />
        ))}
      </div>
    </>
  );
}

export default function SiteLoaderStage({
  config,
  crestUrl,
  schoolName,
  playKey = 0,
  inlinePreviewHtml,
  inlineExtractedPayload,
  inlineLottieData,
  compact = false,
}: SiteLoaderStageProps) {
  const [mediaErrorKey, setMediaErrorKey] = useState<string>('');

  const bg = config.backgroundColor || '#ffffff';
  const darkBg = isDarkHexColor(bg);
  const rawWidth = Number(config.maxWidthPx) || 360;
  const stageWidth = compact ? Math.min(rawWidth, 220) : Math.max(120, Math.min(720, rawWidth));
  const iframeHeight = compact ? 210 : Math.min(Math.round(stageWidth * 1.15), 520);

  const mediaSrc = (config.mediaUrl || '').trim();
  const isLottieMedia =
    config.mediaKind === 'lottie' || mediaSrc.toLowerCase().endsWith('.json') || Boolean(inlineLottieData);

  const renderVisual = () => {
    if (config.mode === 'preset') {
      if (config.presetId === 'rajabari-layered') {
        const src = `/assets/aistudio/rajabari_hat_exact_logo_loader_a9f06f80.html?r=${encodeURIComponent(
          String(playKey)
        )}`;
        return (
          <iframe
            key={`rajabari-${String(playKey)}`}
            sandbox=""
            title="Rajabari Hat Animated Logo Loader"
            src={src}
            style={{
              width: `${stageWidth}px`,
              maxWidth: '86vw',
              height: `${iframeHeight}px`,
              maxHeight: compact ? '210px' : '64vh',
            }}
            className="border-0 bg-transparent pointer-events-none select-none"
          />
        );
      }

      if (config.presetId === 'crest-orbit') {
        const ringSize = compact ? 132 : Math.min(Math.max(140, Math.round(stageWidth * 0.56)), 280);
        const crestSize = Math.round(ringSize * 0.54);
        return (
          <div
            key={`orbit-${String(playKey)}`}
            style={{ width: `${ringSize}px`, height: `${ringSize}px` }}
            className="relative flex items-center justify-center"
          >
            <motion.div
              initial={{ rotate: 0, opacity: 0, scale: 0.85 }}
              animate={{ rotate: 360, opacity: 1, scale: 1 }}
              transition={{
                rotate: { repeat: Infinity, duration: 5.5, ease: 'linear' },
                opacity: { duration: 0.45 },
                scale: { duration: 0.65, ease: [0.16, 1, 0.3, 1] },
              }}
              className={`absolute inset-0 rounded-full border-2 border-dashed ${
                darkBg ? 'border-sky-300/60' : 'border-primary-container/50'
              }`}
            />
            <motion.div
              initial={{ rotate: 0, opacity: 0 }}
              animate={{ rotate: -360, opacity: 0.85 }}
              transition={{
                rotate: { repeat: Infinity, duration: 8, ease: 'linear' },
                opacity: { duration: 0.6 },
              }}
              className={`absolute inset-3 rounded-full border ${
                darkBg ? 'border-emerald-300/40' : 'border-emerald-500/35'
              }`}
            />
            <motion.div
              initial={{ scale: 0.72, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
              style={{ width: `${crestSize}px`, height: `${crestSize}px` }}
              className="flex items-center justify-center"
            >
              <BrandCrest
                crestUrl={crestUrl}
                schoolName={schoolName}
                className="w-full h-full object-contain"
                fallbackClassName="w-full h-full rounded-2xl bg-primary-fixed/40 text-primary-container flex items-center justify-center"
                fallbackIconClassName="w-1/2 h-1/2"
              />
            </motion.div>
          </div>
        );
      }

      const pulseSize = compact ? 108 : Math.min(Math.max(120, Math.round(stageWidth * 0.48)), 240);
      return (
        <motion.div
          key={`pulse-${String(playKey)}`}
          initial={{ scale: 0.78, opacity: 0 }}
          animate={{ scale: [0.78, 1.05, 1], opacity: 1 }}
          transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
          style={{ width: `${pulseSize}px`, height: `${pulseSize}px` }}
          className="relative flex items-center justify-center"
        >
          <motion.div
            animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.12, 0.35] }}
            transition={{ repeat: Infinity, duration: 2.1, ease: 'easeInOut' }}
            className={`absolute -inset-4 rounded-full ${
              darkBg ? 'bg-white/10' : 'bg-primary-container/15'
            }`}
          />
          <BrandCrest
            crestUrl={crestUrl}
            schoolName={schoolName}
            className="relative w-full h-full object-contain"
            fallbackClassName="relative w-full h-full rounded-2xl bg-primary-fixed/50 text-primary-container flex items-center justify-center"
            fallbackIconClassName="w-1/2 h-1/2"
          />
        </motion.div>
      );
    }

    if (config.mode === 'custom-media') {
      if (isLottieMedia && (mediaSrc || inlineLottieData)) {
        return (
          <LottieCanvas
            src={mediaSrc}
            inlineData={inlineLottieData}
            widthPx={stageWidth}
            playKey={playKey}
          />
        );
      }

      const activeKey = `${mediaSrc}::${String(playKey)}`;
      if (!mediaSrc || mediaErrorKey === activeKey) {
        return (
          <div className="flex flex-col items-center gap-3 text-center">
            <BrandCrest
              crestUrl={crestUrl}
              schoolName={schoolName}
              className="w-24 h-24 object-contain"
              fallbackClassName="w-24 h-24 rounded-2xl bg-primary-fixed/40 text-primary-container flex items-center justify-center"
              fallbackIconClassName="w-10 h-10"
            />
            <span className={`text-xs ${darkBg ? 'text-slate-300' : 'text-slate-500'}`}>
              {mediaSrc ? 'Could not load custom media asset.' : 'Upload an animated GIF, WebP, SVG, or Lottie file.'}
            </span>
          </div>
        );
      }

      return (
        <motion.img
          key={activeKey}
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          src={mediaSrc}
          alt={schoolName || 'Animated Site Loader'}
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setMediaErrorKey(activeKey)}
          style={{
            width: `${stageWidth}px`,
            maxWidth: '84vw',
            maxHeight: compact ? '200px' : '62vh',
          }}
          className="object-contain select-none pointer-events-none"
        />
      );
    }

    if (config.customHtmlRenderMode === 'extracted-layers') {
      return (
        <ExtractedLayersView
          assetVersion={config.customHtmlAssetVersion}
          inlinePayload={inlineExtractedPayload}
          widthPx={stageWidth}
          playKey={playKey}
        />
      );
    }

    if (!inlinePreviewHtml && !config.customHtmlAssetVersion) {
      return (
        <div className={`text-xs px-4 text-center ${darkBg ? 'text-slate-300' : 'text-slate-500'}`}>
          Upload or paste a custom HTML loader to preview it here.
        </div>
      );
    }

    const htmlSrc = inlinePreviewHtml
      ? undefined
      : `/api/branding/loader-asset?type=html&v=${encodeURIComponent(
          config.customHtmlAssetVersion || ''
        )}&r=${encodeURIComponent(String(playKey))}`;

    return (
      <iframe
        key={`html-${String(playKey)}-${config.customHtmlAssetVersion || 'inline'}`}
        sandbox=""
        title="Custom HTML Site Loader"
        srcDoc={inlinePreviewHtml || undefined}
        src={htmlSrc}
        style={{
          width: `${stageWidth}px`,
          maxWidth: '86vw',
          height: `${iframeHeight}px`,
          maxHeight: compact ? '210px' : '64vh',
        }}
        className="border-0 bg-transparent pointer-events-none select-none"
      />
    );
  };

  return (
    <div
      style={{ backgroundColor: bg }}
      className="w-full h-full flex flex-col items-center justify-center gap-3 p-4 overflow-hidden select-none"
    >
      {renderVisual()}
      {(config.showSchoolName || (config.taglineText && config.taglineText.trim())) && (
        <motion.div
          key={`caption-${String(playKey)}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.25 }}
          className="text-center px-4 max-w-md"
        >
          {config.showSchoolName && schoolName && (
            <p
              className={`font-bold tracking-tight ${compact ? 'text-sm' : 'text-lg sm:text-xl'} ${
                darkBg ? 'text-white' : 'text-slate-900'
              }`}
            >
              {schoolName}
            </p>
          )}
          {config.taglineText && config.taglineText.trim() && (
            <p
              className={`${compact ? 'text-[11px]' : 'text-xs sm:text-sm'} mt-0.5 ${
                darkBg ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {config.taglineText.trim()}
            </p>
          )}
        </motion.div>
      )}
    </div>
  );
}
