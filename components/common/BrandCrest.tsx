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

export default function BrandCrest({
  crestUrl,
  schoolName = 'Institute Crest',
  className = 'h-10 w-auto object-contain shrink-0',
  fallbackClassName = 'w-10 h-10 rounded-xl bg-primary-fixed/50 text-primary-container flex items-center justify-center shrink-0',
  fallbackIconClassName = 'w-5 h-5',
}: BrandCrestProps) {
  const normalized = (crestUrl || '').trim();
  const isRemoteHttp = /^https?:\/\//i.test(normalized);
  const resolvedSrc = !normalized
    ? ''
    : isRemoteHttp
    ? `/api/branding/crest?v=${hashCrestKey(normalized)}`
    : normalized;

  const [failedSrc, setFailedSrc] = useState<string>('');

  if (!resolvedSrc || failedSrc === resolvedSrc) {
    return (
      <div className={fallbackClassName} aria-label={schoolName}>
        <GraduationCap className={fallbackIconClassName} />
      </div>
    );
  }

  return (
    <img
      key={resolvedSrc}
      src={resolvedSrc}
      alt={schoolName}
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(resolvedSrc)}
    />
  );
}
