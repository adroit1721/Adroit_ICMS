import type { CMSConfig } from './types';

export const LEGACY_DEMO_CREST_URL =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuCoUgSJB0i8cnnNuZ5XgslAKf0c9kSxR9zfluYj5-5hqwq_RUY3rgHqd5KWV3GvJikA7aM2PZtFkxjrtj6V4KkOXYBoGNo0bubmRfTO3eQB19j8NsvXoAgfqGfuRnlj4kT9_Z1FcOKgJNRCvhnE-PQ6G_Oej4Tic7nIZI25IBzoYjNFzYRA239ER-FlZPhFxfsGHuwaQqUu_1MifNH9r2Qup_cey4_34QqZczyMXZ5A';

export function sanitizeDemoAssetUrl(rawUrl: string | undefined): string {
  const url = (rawUrl || '').trim();
  if (!url || url === LEGACY_DEMO_CREST_URL) return '';
  return url;
}

export function isPlaceholderFaviconUrl(rawUrl: string | undefined): boolean {
  const url = (rawUrl || '').trim();
  return !url || url === '/icon.svg' || url === '/favicon.ico';
}

function toCloudinaryIconSize(url: string, size: number): string {
  if (!url) return '';
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.ico') || lower.endsWith('.svg')) {
    return url;
  }
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    return url.replace('/upload/', `/upload/w_${size},h_${size},c_pad,f_png/`);
  }
  return url;
}

export function resolveBrandCrestUrl(cms?: Partial<CMSConfig> | null): string {
  return sanitizeDemoAssetUrl(cms?.crestUrl);
}

export function resolveBrandFaviconUrl(
  cms?: Partial<CMSConfig> | null,
  size: 32 | 48 | 64 | 180 = 64
): string {
  const explicitFavicon = sanitizeDemoAssetUrl(cms?.faviconUrl);
  if (!isPlaceholderFaviconUrl(explicitFavicon)) {
    return toCloudinaryIconSize(explicitFavicon, size);
  }

  const crestFallback = resolveBrandCrestUrl(cms);
  if (crestFallback) {
    return toCloudinaryIconSize(crestFallback, size);
  }

  return '';
}

export function resolveAppleTouchIconUrl(cms?: Partial<CMSConfig> | null): string {
  const resolved = resolveBrandFaviconUrl(cms, 180);
  if (resolved && !resolved.toLowerCase().split('?')[0].endsWith('.svg')) {
    return resolved;
  }
  return '/apple-touch-icon.png';
}

export function inferIconMimeType(url: string): string | undefined {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.png') || (lower.includes('res.cloudinary.com') && lower.includes('f_png'))) {
    return 'image/png';
  }
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return undefined;
}

function toSizedPngIconUrl(rawUrl: string | undefined, size: 192 | 512): string | null {
  const url = sanitizeDemoAssetUrl(rawUrl);
  if (!url) return null;
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    return url.replace('/upload/', `/upload/w_${size},h_${size},c_pad,f_png/`);
  }
  if (url.toLowerCase().split('?')[0].endsWith('.png')) {
    return url;
  }
  return null;
}

function toMaskablePngIconUrl(rawUrl: string | undefined): string | null {
  const url = sanitizeDemoAssetUrl(rawUrl);
  if (!url) return null;
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    return url.replace('/upload/', '/upload/w_384,h_384,c_fit/w_512,h_512,c_lpad,b_white,f_png/');
  }
  return null;
}

export interface ManifestIconSpec {
  src: string;
  sizes: string;
  type?: string;
  purpose?: 'any' | 'maskable' | 'monochrome';
}

export function resolveManifestIcons(cmsData?: Partial<CMSConfig> | null): {
  brandIcon192: string;
  brandIcon512: string;
  brandMaskable512: string;
  icons: ManifestIconSpec[];
} {
  const customFavicon = isPlaceholderFaviconUrl(cmsData?.faviconUrl)
    ? ''
    : sanitizeDemoAssetUrl(cmsData?.faviconUrl);
  const customCrest = sanitizeDemoAssetUrl(cmsData?.crestUrl);

  const brandIcon192 =
    toSizedPngIconUrl(customCrest, 192) ||
    toSizedPngIconUrl(customFavicon, 192) ||
    '/pwa-192x192.png';
  const brandIcon512 =
    toSizedPngIconUrl(customCrest, 512) ||
    toSizedPngIconUrl(customFavicon, 512) ||
    '/pwa-512x512.png';
  const brandMaskable512 =
    toMaskablePngIconUrl(customCrest) ||
    toMaskablePngIconUrl(customFavicon) ||
    '/pwa-maskable-512x512.png';

  const icons: ManifestIconSpec[] = [
    {
      src: brandIcon192,
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: brandIcon512,
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: brandMaskable512,
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ];

  const rawBrandLogo = customCrest || customFavicon;
  if (rawBrandLogo && rawBrandLogo !== brandIcon192 && !rawBrandLogo.includes('res.cloudinary.com')) {
    icons.unshift({
      src: rawBrandLogo,
      sizes: 'any',
      purpose: 'any',
    });
  }

  return { brandIcon192, brandIcon512, brandMaskable512, icons };
}

