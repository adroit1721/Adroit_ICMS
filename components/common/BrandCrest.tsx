'use client';

import { useState } from 'react';
import { GraduationCap } from 'lucide-react';

interface BrandCrestProps {
  crestUrl?: string;
  schoolName?: string;
  className?: string;
  fallbackClassName?: string;
  fallbackIconClassName?: string;
}

function hashCrestKey(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function isDirectCdnUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export default function BrandCrest({
  crestUrl,
  schoolName = 'Institute Crest',
  className = 'h-10 w-auto object-contain shrink-0',
  fallbackClassName = 'w-10 h-10 rounded-xl bg-primary-fixed/50 text-primary-container flex items-center justify-center shrink-0',
  fallbackIconClassName = 'w-5 h-5',
}: BrandCrestProps) {
  const normalized = (crestUrl || '').trim();
  const isRemoteHttp = /^https?:\/\//i.test(normalized);
  const proxySrc = isRemoteHttp ? `/api/branding/crest?v=${hashCrestKey(normalized)}` : '';
  const primarySrc = !normalized
    ? ''
    : isDirectCdnUrl(normalized)
    ? normalized
    : isRemoteHttp
    ? proxySrc
    : normalized;

  const [errorState, setErrorState] = useState<{ src: string; triedProxy: boolean } | null>(null);
  const sameSourceError = errorState && errorState.src === primarySrc ? errorState : null;
  const usingFallbackProxy = Boolean(
    sameSourceError && isDirectCdnUrl(normalized) && !sameSourceError.triedProxy && proxySrc
  );
  const activeSrc = usingFallbackProxy ? proxySrc : primarySrc;
  const permanentlyFailed = Boolean(
    sameSourceError && (!isDirectCdnUrl(normalized) || sameSourceError.triedProxy)
  );

  if (!activeSrc || permanentlyFailed) {
    return (
      <div className={fallbackClassName} aria-label={schoolName}>
        <GraduationCap className={fallbackIconClassName} />
      </div>
    );
  }

  return (
    <img
      key={activeSrc}
      src={activeSrc}
      alt={schoolName}
      className={className}
      referrerPolicy="no-referrer"
      onError={() => {
        if (isDirectCdnUrl(normalized) && !usingFallbackProxy) {
          setErrorState({ src: primarySrc, triedProxy: false });
        } else {
          setErrorState({ src: primarySrc, triedProxy: true });
        }
      }}
    />
  );
}
