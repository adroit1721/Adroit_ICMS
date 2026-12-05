import { DEFAULT_CMS_CONFIG } from '@/lib/defaults';
import { sanitizeDemoAssetUrl } from '@/lib/branding';
import type { CMSConfig } from '@/lib/types';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import { getDb } from '@/lib/server/mongodb';

const BRANDING_CACHE_TTL_MS = 60_000;

let cachedCmsConfig: CMSConfig | null = null;
let cachedAtMs = 0;

export function invalidatePublicBrandingCache(): void {
  cachedCmsConfig = null;
  cachedAtMs = 0;
}

export function sanitizePublicCmsConfig(raw?: Partial<CMSConfig> | null): CMSConfig {
  const merged: CMSConfig = {
    ...DEFAULT_CMS_CONFIG,
    ...(raw || {}),
    crestUrl: sanitizeDemoAssetUrl(raw?.crestUrl),
    faviconUrl: sanitizeDemoAssetUrl(raw?.faviconUrl),
    cloudinaryCloudName: '',
    cloudinaryUploadPreset: '',
    stats: {
      ...DEFAULT_CMS_CONFIG.stats,
      ...(raw?.stats || {}),
    },
    academicsPageConfig: {
      ...DEFAULT_CMS_CONFIG.academicsPageConfig!,
      ...(raw?.academicsPageConfig || {}),
    },
    alumniPageConfig: {
      ...DEFAULT_CMS_CONFIG.alumniPageConfig!,
      ...(raw?.alumniPageConfig || {}),
      featuredAlumni:
        raw?.alumniPageConfig?.featuredAlumni ??
        DEFAULT_CMS_CONFIG.alumniPageConfig!.featuredAlumni,
    },
    contactPageConfig: {
      ...DEFAULT_CMS_CONFIG.contactPageConfig!,
      ...(raw?.contactPageConfig || {}),
    },
  };

  return merged;
}

export async function getServerPublicCmsConfig(): Promise<CMSConfig | null> {
  const now = Date.now();
  if (cachedCmsConfig && now - cachedAtMs < BRANDING_CACHE_TTL_MS) {
    return cachedCmsConfig;
  }

  try {
    const rawCms = await Promise.race([
      (async () => {
        const db = await getDb();
        const settings = await ensureSettingsDoc(db);
        return settings.cmsConfig;
      })(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
    ]);

    if (!rawCms) {
      return cachedCmsConfig;
    }
    const sanitized = sanitizePublicCmsConfig(rawCms);
    cachedCmsConfig = sanitized;
    cachedAtMs = Date.now();
    return sanitized;
  } catch {
    return cachedCmsConfig;
  }
}
