'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Play,
  RotateCcw,
  Maximize2,
  UploadCloud,
  Code2,
  Image as ImageIcon,
  Layers,
  ShieldCheck,
  Monitor,
  Smartphone,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  FileCode2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { DEFAULT_SITE_LOADER_CONFIG } from '@/lib/defaults';
import { parseHtmlLoaderLayers, validateLottieJsonText } from '@/lib/loader-html-parser';
import SiteLoaderStage from '@/components/common/SiteLoaderStage';
import type {
  ExtractedLoaderPayload,
  SiteLoaderConfig,
  SiteLoaderFrequency,
  SiteLoaderHtmlRenderMode,
  SiteLoaderMediaKind,
  SiteLoaderMode,
  SiteLoaderPresetId,
} from '@/lib/types';

interface SiteLoaderSettingsSectionProps {
  value?: SiteLoaderConfig;
  crestUrl?: string;
  schoolName?: string;
  cloudinaryConfigured: boolean;
  onChange: (next: SiteLoaderConfig) => void;
}

const PRESET_OPTIONS: Array<{
  id: SiteLoaderPresetId;
  title: string;
  subtitle: string;
  detail: string;
}> = [
  {
    id: 'rajabari-layered',
    title: 'Rajabari Hat 4-Layer Logo',
    subtitle: 'Exact multi-layer PNG animation',
    detail: 'Dual rotating crest layers + illuminated nameplate flash',
  },
  {
    id: 'crest-pulse',
    title: 'School Crest Pulse',
    subtitle: 'Uses your uploaded School Crest',
    detail: 'Smooth scale settle with a gentle radial halo',
  },
  {
    id: 'crest-orbit',
    title: 'School Crest Orbit',
    subtitle: 'Uses your uploaded School Crest',
    detail: 'Dual counter-rotating orbital rings around crest',
  },
];

export default function SiteLoaderSettingsSection({
  value,
  crestUrl,
  schoolName,
  cloudinaryConfigured,
  onChange,
}: SiteLoaderSettingsSectionProps) {
  const config: SiteLoaderConfig = {
    ...DEFAULT_SITE_LOADER_CONFIG,
    ...(value || {}),
  };

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const htmlInputRef = useRef<HTMLInputElement>(null);

  const [playKey, setPlayKey] = useState(1);
  const [livePreviewOpen, setLivePreviewOpen] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pastePanelOpen, setPastePanelOpen] = useState(false);
  const [pastedHtml, setPastedHtml] = useState('');
  const [inlinePreviewHtml, setInlinePreviewHtml] = useState<string>('');
  const [inlineExtractedPayload, setInlineExtractedPayload] =
    useState<ExtractedLoaderPayload | null>(null);
  const [inlineLottieData, setInlineLottieData] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!livePreviewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLivePreviewOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [livePreviewOpen]);

  const updateConfig = (patch: Partial<SiteLoaderConfig>) => {
    onChange({
      ...config,
      ...patch,
    });
  };

  const replayAnimation = () => {
    setPlayKey((k) => k + 1);
  };

  const handleMediaFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const lower = file.name.toLowerCase();
      const isJson = file.type === 'application/json' || lower.endsWith('.json');

      if (isJson) {
        const text = await file.text();
        const validation = validateLottieJsonText(text);
        if (!validation.valid) {
          setErrorMsg(validation.error || 'Invalid Lottie JSON animation.');
          return;
        }
        const parsedObj = JSON.parse(text) as Record<string, unknown>;
        const res = await fetch('/api/branding/loader-asset', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'erp-client',
          },
          body: JSON.stringify({
            kind: 'lottie',
            fileName: file.name,
            content: text,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; assetUrl?: string; error?: string };
        if (!res.ok || !data.assetUrl) {
          setErrorMsg(data.error || 'Failed to save Lottie animation.');
          return;
        }
        setInlineLottieData(parsedObj);
        updateConfig({
          mode: 'custom-media',
          mediaKind: 'lottie',
          mediaUrl: data.assetUrl,
          mediaPublicId: '',
          mediaFileName: file.name,
        });
        setStatusMsg(`Lottie animation "${file.name}" saved.`);
        replayAnimation();
        return;
      }

      if (cloudinaryConfigured) {
        const body = new FormData();
        body.append('file', file);
        body.append('folder', 'erp/cms');
        const cloudRes = await fetch('/api/media/upload', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-Requested-With': 'erp-client' },
          body,
        });
        const cloudData = (await cloudRes.json()) as {
          url?: string;
          publicId?: string;
          error?: string;
        };
        if (cloudRes.ok && cloudData.url) {
          setInlineLottieData(null);
          updateConfig({
            mode: 'custom-media',
            mediaKind: 'image',
            mediaUrl: cloudData.url,
            mediaPublicId: cloudData.publicId || '',
            mediaFileName: file.name,
          });
          setStatusMsg(`Uploaded "${file.name}" to Cloudinary.`);
          replayAnimation();
          return;
        }
      }

      const localBody = new FormData();
      localBody.append('file', file);
      const localRes = await fetch('/api/branding/loader-asset', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'erp-client' },
        body: localBody,
      });
      const localData = (await localRes.json()) as {
        ok?: boolean;
        assetUrl?: string;
        error?: string;
      };
      if (!localRes.ok || !localData.assetUrl) {
        setErrorMsg(localData.error || 'Failed to upload custom loader media.');
        return;
      }
      setInlineLottieData(null);
      updateConfig({
        mode: 'custom-media',
        mediaKind: 'image',
        mediaUrl: localData.assetUrl,
        mediaPublicId: '',
        mediaFileName: file.name,
      });
      setStatusMsg(`Saved "${file.name}" in loader storage.`);
      replayAnimation();
    } catch {
      setErrorMsg('Failed to process the selected loader media file.');
    } finally {
      setUploading(false);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const saveHtmlLoaderContent = async (rawHtml: string, fileName: string) => {
    if (!rawHtml.trim()) {
      setErrorMsg('Please provide valid HTML content.');
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const extracted = parseHtmlLoaderLayers(rawHtml);
      const res = await fetch('/api/branding/loader-asset', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          kind: 'html',
          fileName,
          content: rawHtml,
          extractedPayload: extracted,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        version?: string;
        layerCount?: number;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !data.version) {
        setErrorMsg(data.error || 'Failed to store HTML loader.');
        return;
      }

      const layerCount = data.layerCount || 0;
      setInlinePreviewHtml(rawHtml);
      setInlineExtractedPayload(extracted);

      const nextBg =
        extracted?.backgroundColor && config.backgroundColor === '#ffffff'
          ? extracted.backgroundColor
          : config.backgroundColor;

      updateConfig({
        mode: 'custom-html',
        customHtmlAssetVersion: data.version,
        customHtmlFileName: data.fileName || fileName,
        customHtmlLayerCount: layerCount,
        customHtmlRenderMode:
          config.customHtmlRenderMode === 'extracted-layers' && layerCount === 0
            ? 'sandbox'
            : config.customHtmlRenderMode || 'sandbox',
        backgroundColor: nextBg,
      });

      setStatusMsg(
        layerCount > 0
          ? `HTML loader saved (${layerCount} animated image layer${layerCount > 1 ? 's' : ''} extracted).`
          : 'HTML loader saved for sandboxed rendering.'
      );
      setPastePanelOpen(false);
      replayAnimation();
    } catch {
      setErrorMsg('Failed to parse or upload custom HTML loader.');
    } finally {
      setUploading(false);
    }
  };

  const handleHtmlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setPastedHtml(text);
      await saveHtmlLoaderContent(text, file.name);
    } finally {
      if (htmlInputRef.current) htmlInputRef.current.value = '';
    }
  };

  const handleImportRajabariHtml = async () => {
    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/assets/aistudio/rajabari_hat_exact_logo_loader_a9f06f80.html');
      if (!res.ok) {
        setErrorMsg('Could not load bundled Rajabari Hat HTML template.');
        return;
      }
      const htmlText = await res.text();
      setPastedHtml(htmlText);
      await saveHtmlLoaderContent(htmlText, 'rajabari_hat_exact_logo_loader.html');
    } catch {
      setErrorMsg('Failed to import Rajabari Hat HTML template.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteHtmlAsset = async () => {
    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await fetch('/api/branding/loader-asset', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-Requested-With': 'erp-client' },
      });
      setInlinePreviewHtml('');
      setInlineExtractedPayload(null);
      setPastedHtml('');
      updateConfig({
        customHtmlAssetVersion: '',
        customHtmlFileName: '',
        customHtmlLayerCount: 0,
        customHtmlRenderMode: 'sandbox',
      });
      setStatusMsg('Removed custom HTML loader asset.');
    } catch {
      setErrorMsg('Failed to delete stored HTML asset.');
    } finally {
      setUploading(false);
    }
  };

  const modeButtons: Array<{ id: SiteLoaderMode; label: string; icon: typeof Sparkles }> = [
    { id: 'preset', label: 'Preset Animations', icon: Sparkles },
    { id: 'custom-media', label: 'Custom Image / Lottie', icon: ImageIcon },
    { id: 'custom-html', label: 'Custom HTML Loader', icon: Code2 },
  ];

  return (
    <div className="rounded-3xl bg-surface-container-lowest/90 border border-outline-variant/25 p-6 space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-outline-variant/20">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed/40 text-primary-container flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-on-surface">
              Website Launch Loader &amp; Logo Animation
            </h2>
            <p className="text-xs text-on-surface-variant">
              Configure the public splash animation displayed when visitors open your school website.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              replayAnimation();
              setLivePreviewOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-bold cursor-pointer transition-colors"
          >
            <Play className="w-3.5 h-3.5 text-primary-container" />
            <span>Live Preview</span>
          </button>

          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-surface-container-low/80 border border-outline-variant/25 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => updateConfig({ enabled: e.target.checked })}
              className="w-4 h-4 accent-primary-container rounded cursor-pointer"
            />
            <span className="text-xs font-bold text-on-surface">
              {config.enabled ? 'Loader Enabled' : 'Enable Loader'}
            </span>
          </label>
        </div>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-2xl bg-surface-container-low/80 border border-outline-variant/20">
        {modeButtons.map((tab) => {
          const Icon = tab.icon;
          const active = config.mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                updateConfig({ mode: tab.id });
                replayAnimation();
              }}
              className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                active
                  ? 'bg-primary-container text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-lowest/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Status / Error Feedback */}
      {(statusMsg || errorMsg) && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-xs font-medium border ${
            errorMsg
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {errorMsg ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{errorMsg || statusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setStatusMsg(null);
            }}
            className="text-current/70 hover:text-current cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mode Panels */}
      {config.mode === 'preset' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PRESET_OPTIONS.map((preset) => {
            const selected = config.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  updateConfig({ presetId: preset.id });
                  replayAnimation();
                }}
                className={`text-left p-4 rounded-2xl border transition-colors cursor-pointer space-y-1.5 ${
                  selected
                    ? 'bg-primary-fixed/30 border-primary-container ring-1 ring-primary-container/30'
                    : 'bg-surface-container-low/60 border-outline-variant/25 hover:bg-surface-container-low'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-on-surface">{preset.title}</span>
                  {selected && <CheckCircle2 className="w-4 h-4 text-primary-container shrink-0" />}
                </div>
                <p className="text-[11px] font-semibold text-primary-container/90">
                  {preset.subtitle}
                </p>
                <p className="text-[11px] text-on-surface-variant leading-relaxed">
                  {preset.detail}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {config.mode === 'custom-media' && (
        <div className="p-5 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider">
                Custom Animated Image or Lottie JSON
              </h3>
              <p className="text-[11px] text-on-surface-variant mt-0.5">
                Upload an animated <strong>GIF</strong>, <strong>WebP</strong>, <strong>SVG</strong>,{' '}
                <strong>PNG</strong>, or a <strong>Lottie (.json)</strong> vector animation (max 4 MB).
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={mediaInputRef}
                type="file"
                accept=".gif,.webp,.svg,.png,.jpg,.jpeg,.json,image/gif,image/webp,image/svg+xml,image/png,image/jpeg,application/json"
                onChange={handleMediaFileUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => mediaInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UploadCloud className="w-3.5 h-3.5" />
                )}
                <span>{uploading ? 'Uploading...' : 'Upload Animation'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                Hosted Asset URL
              </label>
              <input
                type="text"
                value={config.mediaUrl}
                onChange={(e) => {
                  setInlineLottieData(null);
                  updateConfig({
                    mediaUrl: e.target.value,
                    mediaPublicId: e.target.value.trim() ? config.mediaPublicId : '',
                  });
                }}
                placeholder="https://... or /api/branding/loader-asset?type=lottie&v=..."
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                Asset Format
              </label>
              <select
                value={config.mediaKind || 'image'}
                onChange={(e) =>
                  updateConfig({ mediaKind: e.target.value as SiteLoaderMediaKind })
                }
                className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs font-semibold cursor-pointer"
              >
                <option value="image">Animated Image (GIF / WebP / SVG)</option>
                <option value="lottie">Lottie Animation (.json)</option>
              </select>
            </div>
          </div>

          {config.mediaFileName && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/20 text-[11px]">
              <span className="text-on-surface-variant truncate">
                Active File: <strong className="text-on-surface">{config.mediaFileName}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setInlineLottieData(null);
                  updateConfig({ mediaUrl: '', mediaPublicId: '', mediaFileName: '' });
                }}
                className="text-rose-600 hover:text-rose-700 font-semibold cursor-pointer shrink-0"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {config.mode === 'custom-html' && (
        <div className="p-5 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider">
                Custom HTML / CSS Layered Logo Loader
              </h3>
              <p className="text-[11px] text-on-surface-variant mt-0.5">
                Upload a self-contained <code className="font-mono">.html</code> file or import your
                4-layer Rajabari Hat template. Rendered safely with zero script execution.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={htmlInputRef}
                type="file"
                accept=".html,.htm,text/html"
                onChange={handleHtmlFileUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => htmlInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileCode2 className="w-3.5 h-3.5" />
                )}
                <span>Upload .HTML</span>
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={handleImportRajabariHtml}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Layers className="w-3.5 h-3.5 text-primary-container" />
                <span>Import Rajabari HTML</span>
              </button>

              <button
                type="button"
                onClick={() => setPastePanelOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container border border-outline-variant/30 text-on-surface text-xs font-semibold cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Paste Code</span>
                {pastePanelOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {pastePanelOpen && (
            <div className="space-y-2.5 p-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant/25">
              <textarea
                rows={6}
                value={pastedHtml}
                onChange={(e) => setPastedHtml(e.target.value)}
                placeholder="Paste your <!DOCTYPE html> ... <style>@keyframes ...</style> ... <img class='layer' src='data:image/png;base64,...'> markup here"
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low/70 border border-outline-variant/30 text-[11px] font-mono resize-y"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-on-surface-variant">
                  Only CSS animations and safe image layers are retained. Scripts are blocked.
                </span>
                <button
                  type="button"
                  disabled={uploading || !pastedHtml.trim()}
                  onClick={() => saveHtmlLoaderContent(pastedHtml, 'pasted-loader.html')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <span>Apply &amp; Save HTML</span>
                </button>
              </div>
            </div>
          )}

          {/* Render Strategy & Active Asset Readout */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                updateConfig({ customHtmlRenderMode: 'sandbox' });
                replayAnimation();
              }}
              className={`text-left p-3.5 rounded-xl border cursor-pointer transition-colors ${
                (config.customHtmlRenderMode || 'sandbox') === 'sandbox'
                  ? 'bg-primary-fixed/30 border-primary-container'
                  : 'bg-surface-container-lowest border-outline-variant/25 hover:bg-surface-container-low'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary-container" />
                  Sandboxed Container
                </span>
                {(config.customHtmlRenderMode || 'sandbox') === 'sandbox' && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary-container" />
                )}
              </div>
              <p className="text-[11px] text-on-surface-variant mt-1">
                Preserves exact HTML/CSS fidelity inside an isolated, script-disabled sandbox frame.
              </p>
            </button>

            <button
              type="button"
              disabled={(config.customHtmlLayerCount || 0) === 0}
              onClick={() => {
                updateConfig({ customHtmlRenderMode: 'extracted-layers' });
                replayAnimation();
              }}
              className={`text-left p-3.5 rounded-xl border transition-colors ${
                (config.customHtmlLayerCount || 0) === 0
                  ? 'opacity-55 cursor-not-allowed bg-surface-container-lowest/60 border-outline-variant/20'
                  : config.customHtmlRenderMode === 'extracted-layers'
                  ? 'bg-primary-fixed/30 border-primary-container cursor-pointer'
                  : 'bg-surface-container-lowest border-outline-variant/25 hover:bg-surface-container-low cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-primary-container" />
                  Extracted Safe Layers
                </span>
                {config.customHtmlRenderMode === 'extracted-layers' && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary-container" />
                )}
              </div>
              <p className="text-[11px] text-on-surface-variant mt-1 tabular-nums">
                {(config.customHtmlLayerCount || 0) > 0
                  ? `${config.customHtmlLayerCount} animated image layer${
                      (config.customHtmlLayerCount || 0) > 1 ? 's' : ''
                    } extracted natively without an iframe.`
                  : 'Upload multi-layer image HTML (like Rajabari Hat) to unlock native layer extraction.'}
              </p>
            </button>
          </div>

          {config.customHtmlAssetVersion && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/20 text-[11px]">
              <div className="flex items-center gap-2 truncate">
                <FileCode2 className="w-3.5 h-3.5 text-primary-container shrink-0" />
                <span className="text-on-surface-variant truncate">
                  Stored HTML:{' '}
                  <strong className="text-on-surface">{config.customHtmlFileName}</strong>
                </span>
                {(config.customHtmlLayerCount || 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold tabular-nums shrink-0">
                    {config.customHtmlLayerCount} layers
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={handleDeleteHtmlAsset}
                className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Appearance & Behavior + Inline Stage Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
        {/* Controls */}
        <div className="lg:col-span-7 p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 space-y-4">
          <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider">
            Behavior &amp; Stage Appearance
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Backdrop Color */}
            <div>
              <label className="block text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                Backdrop Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={config.backgroundColor || '#ffffff'}
                  onChange={(e) => updateConfig({ backgroundColor: e.target.value })}
                  className="w-10 h-9 rounded-lg border border-outline-variant/30 bg-transparent cursor-pointer shrink-0"
                  aria-label="Loader backdrop color"
                />
                <input
                  type="text"
                  value={config.backgroundColor || '#ffffff'}
                  onChange={(e) => updateConfig({ backgroundColor: e.target.value })}
                  placeholder="#ffffff"
                  className="flex-1 px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => updateConfig({ backgroundColor: '#ffffff' })}
                  title="Light White"
                  className="w-6 h-6 rounded-md border border-slate-300 bg-white cursor-pointer shrink-0"
                />
                <button
                  type="button"
                  onClick={() => updateConfig({ backgroundColor: '#0f172a' })}
                  title="Deep Slate"
                  className="w-6 h-6 rounded-md border border-slate-700 bg-slate-900 cursor-pointer shrink-0"
                />
              </div>
            </div>

            {/* Display Frequency */}
            <div>
              <label className="block text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                Display Frequency
              </label>
              <select
                value={config.frequency}
                onChange={(e) =>
                  updateConfig({ frequency: e.target.value as SiteLoaderFrequency })
                }
                className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs font-semibold cursor-pointer"
              >
                <option value="session">Once per browser session</option>
                <option value="always">Every public page visit</option>
              </select>
            </div>

            {/* Display Duration */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">
                  Display Duration
                </label>
                <span className="text-xs font-bold text-on-surface tabular-nums">
                  {((Number(config.durationMs) || 3200) / 1000).toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={500}
                max={10000}
                step={100}
                value={Number(config.durationMs) || 3200}
                onChange={(e) => updateConfig({ durationMs: Number(e.target.value) })}
                className="w-full accent-primary-container cursor-pointer"
              />
            </div>

            {/* Logo Width */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">
                  Stage Width
                </label>
                <span className="text-xs font-bold text-on-surface tabular-nums">
                  {Number(config.maxWidthPx) || 360}px
                </span>
              </div>
              <input
                type="range"
                min={120}
                max={720}
                step={10}
                value={Number(config.maxWidthPx) || 360}
                onChange={(e) => updateConfig({ maxWidthPx: Number(e.target.value) })}
                className="w-full accent-primary-container cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-outline-variant/15">
            <div className="space-y-2 pt-2">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.showSchoolName}
                  onChange={(e) => updateConfig({ showSchoolName: e.target.checked })}
                  className="w-4 h-4 accent-primary-container rounded cursor-pointer"
                />
                <span className="text-xs font-semibold text-on-surface">
                  Show School Name below logo
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.enableOnTeacherPortal !== false}
                  onChange={(e) => updateConfig({ enableOnTeacherPortal: e.target.checked })}
                  className="w-4 h-4 accent-primary-container rounded cursor-pointer"
                />
                <span className="text-xs font-semibold text-on-surface">
                  Also show loader in Teacher Portal App
                </span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">
                Optional Loader Tagline
              </label>
              <input
                type="text"
                value={config.taglineText || ''}
                onChange={(e) => updateConfig({ taglineText: e.target.value })}
                placeholder="e.g. Excellence in Education"
                className="w-full px-3 py-1.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Mini Stage Preview */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-outline-variant/20 bg-surface-container-lowest/70">
            <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
              Stage Preview
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={replayAnimation}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-[11px] font-semibold text-on-surface cursor-pointer"
                title="Replay animation"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  replayAnimation();
                  setLivePreviewOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-[11px] font-semibold cursor-pointer"
                title="Open full-stage Live Preview"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full Preview</span>
              </button>
            </div>
          </div>

          <div className="relative flex-1 min-h-[240px] flex items-center justify-center">
            <SiteLoaderStage
              config={config}
              crestUrl={crestUrl}
              schoolName={schoolName}
              playKey={playKey}
              inlinePreviewHtml={inlinePreviewHtml}
              inlineExtractedPayload={inlineExtractedPayload}
              inlineLottieData={inlineLottieData}
              compact
            />
          </div>
        </div>
      </div>

      {/* Fullscreen Live Preview Modal */}
      {livePreviewOpen && (
        <div
          className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Website Loader Live Preview"
        >
          {/* Modal Toolbar */}
          <div className="w-full max-w-5xl mb-3 px-4 py-2.5 rounded-2xl bg-white border border-slate-200 shadow-lg flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-900">
                Website Loader Live Preview
              </span>
              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                Duration: {((Number(config.durationMs) || 3200) / 1000).toFixed(1)}s • Width:{' '}
                {Number(config.maxWidthPx) || 360}px
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>

              <button
                type="button"
                onClick={replayAnimation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay Animation</span>
              </button>

              <button
                type="button"
                onClick={() => setLivePreviewOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          {/* Preview Canvas */}
          <div
            className={`relative rounded-3xl overflow-hidden border border-slate-700/60 shadow-2xl transition-all duration-300 ${
              previewViewport === 'mobile'
                ? 'w-[390px] max-w-full h-[680px] max-h-[78vh]'
                : 'w-full max-w-5xl h-[580px] max-h-[78vh]'
            }`}
          >
            <SiteLoaderStage
              config={config}
              crestUrl={crestUrl}
              schoolName={schoolName}
              playKey={playKey}
              inlinePreviewHtml={inlinePreviewHtml}
              inlineExtractedPayload={inlineExtractedPayload}
              inlineLottieData={inlineLottieData}
            />
          </div>
        </div>
      )}
    </div>
  );
}
