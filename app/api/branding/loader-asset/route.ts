import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, COLLECTIONS, bumpSyncVersion } from '@/lib/server/mongodb';
import { invalidatePublicBrandingCache } from '@/lib/server/public-branding';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  isAdminSession,
} from '@/lib/server/security';
import { extractSafeKeyframesCss, isSafeLayerImageSrc, validateLottieJsonText } from '@/lib/loader-html-parser';
import type { ExtractedLoaderLayer, ExtractedLoaderPayload } from '@/lib/types';

const LOADER_ASSET_DOC_ID = 'site_loader_asset';
const MAX_LOADER_ASSET_BYTES = 4 * 1024 * 1024; // 4 MB

const ALLOWED_IMAGE_MIMES = new Set([
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/png',
  'image/jpeg',
]);

interface StoredLoaderAssetDoc {
  _id: string;
  version: string;
  kind: 'html' | 'lottie' | 'image';
  fileName: string;
  mimeType: string;
  bytes: number;
  htmlContent?: string;
  lottieJson?: string;
  imageBase64?: string;
  extractedPayload?: ExtractedLoaderPayload;
  updatedAt: string;
}

function sanitizeExtractedPayload(raw: unknown): ExtractedLoaderPayload | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.layers)) return undefined;

  const layers: ExtractedLoaderLayer[] = [];
  for (let i = 0; i < Math.min(30, obj.layers.length); i++) {
    const item = obj.layers[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const src = String(item.src || '').trim();
    if (!isSafeLayerImageSrc(src)) continue;

    layers.push({
      id: String(item.id || `layer-${i}`).slice(0, 60),
      className: String(item.className || `layer-${i}`)
        .replace(/[^A-Za-z0-9 _-]/g, '')
        .slice(0, 80),
      zIndex: Math.max(-10, Math.min(100, Number(item.zIndex) || i)),
      src,
      alt: String(item.alt || '').slice(0, 120),
      transformOrigin:
        typeof item.transformOrigin === 'string' && /^[0-9.%a-zA-Z\s-]+$/.test(item.transformOrigin)
          ? item.transformOrigin.slice(0, 48)
          : undefined,
      animation:
        typeof item.animation === 'string' && !/[;{}<>]|url\(|expression\(/i.test(item.animation)
          ? item.animation.slice(0, 120)
          : undefined,
      opacity:
        typeof item.opacity === 'string' && /^[0-9.]+$/.test(item.opacity)
          ? item.opacity.slice(0, 10)
          : undefined,
      filter:
        typeof item.filter === 'string' && /^[A-Za-z0-9().%\s-]+$/.test(item.filter)
          ? item.filter.slice(0, 80)
          : undefined,
    });
  }

  if (layers.length === 0) return undefined;

  const aspectRatioRaw = String(obj.aspectRatio || '1 / 1').trim();
  const aspectRatio = /^[0-9.\s/]+$/.test(aspectRatioRaw) ? aspectRatioRaw.slice(0, 24) : '1 / 1';
  const keyframesCss = extractSafeKeyframesCss(String(obj.keyframesCss || ''));
  const bgRaw = String(obj.backgroundColor || '').trim();
  const backgroundColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(bgRaw)
    ? bgRaw
    : undefined;

  return {
    aspectRatio,
    backgroundColor,
    keyframesCss,
    layers,
  };
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const type = (url.searchParams.get('type') || 'html').toLowerCase();

    const db = await getDb();
    const doc = (await db
      .collection(COLLECTIONS.SETTINGS)
      .findOne({ _id: LOADER_ASSET_DOC_ID as never })) as StoredLoaderAssetDoc | null;

    if (!doc) {
      return NextResponse.json({ error: 'No loader asset configured.' }, { status: 404 });
    }

    const cacheHeaders = {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    };

    if (type === 'html' && doc.htmlContent) {
      return new NextResponse(doc.htmlContent, {
        status: 200,
        headers: {
          ...cacheHeaders,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; media-src data: https:;",
        },
      });
    }

    if (type === 'layers' && doc.extractedPayload) {
      return NextResponse.json(doc.extractedPayload, {
        status: 200,
        headers: cacheHeaders,
      });
    }

    if (type === 'lottie' && doc.lottieJson) {
      return new NextResponse(doc.lottieJson, {
        status: 200,
        headers: {
          ...cacheHeaders,
          'Content-Type': 'application/json; charset=utf-8',
        },
      });
    }

    if (type === 'media' && doc.imageBase64 && ALLOWED_IMAGE_MIMES.has(doc.mimeType)) {
      const buf = Buffer.from(doc.imageBase64, 'base64');
      const extraHeaders: Record<string, string> =
        doc.mimeType === 'image/svg+xml'
          ? {
              'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline';",
            }
          : {};
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          ...cacheHeaders,
          ...extraHeaders,
          'Content-Type': doc.mimeType,
        },
      });
    }

    return NextResponse.json({ error: 'Requested loader asset type not found.' }, { status: 404 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load loader asset' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }

  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isAdminSession(session)) {
    return NextResponse.json({ error: 'Admin authorization required.' }, { status: 403 });
  }

  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let kind: 'html' | 'lottie' | 'image' = 'html';
    let fileName = 'custom-loader';
    let mimeType = 'text/html';
    let rawBytes = 0;
    let htmlContent: string | undefined;
    let lottieJson: string | undefined;
    let imageBase64: string | undefined;
    let extractedPayload: ExtractedLoaderPayload | undefined;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      const extractedRaw = formData.get('extractedPayload');

      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'No loader file attached.' }, { status: 400 });
      }
      if (file.size <= 0 || file.size > MAX_LOADER_ASSET_BYTES) {
        return NextResponse.json({ error: 'Loader file must be smaller than 4 MB.' }, { status: 400 });
      }

      fileName = (file.name || 'loader').slice(0, 160);
      const lowerName = fileName.toLowerCase();
      const fileMime = (file.type || '').toLowerCase();
      rawBytes = file.size;

      if (fileMime === 'text/html' || lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
        kind = 'html';
        mimeType = 'text/html';
        htmlContent = await file.text();
        if (typeof extractedRaw === 'string' && extractedRaw.trim()) {
          try {
            extractedPayload = sanitizeExtractedPayload(JSON.parse(extractedRaw));
          } catch {
            extractedPayload = undefined;
          }
        }
      } else if (fileMime === 'application/json' || lowerName.endsWith('.json')) {
        kind = 'lottie';
        mimeType = 'application/json';
        const text = await file.text();
        const check = validateLottieJsonText(text);
        if (!check.valid) {
          return NextResponse.json({ error: check.error || 'Invalid Lottie JSON.' }, { status: 400 });
        }
        lottieJson = text;
      } else if (ALLOWED_IMAGE_MIMES.has(fileMime)) {
        kind = 'image';
        mimeType = fileMime;
        const buf = Buffer.from(await file.arrayBuffer());
        imageBase64 = buf.toString('base64');
      } else {
        return NextResponse.json(
          { error: 'Unsupported file. Upload HTML, Lottie JSON, GIF, WebP, SVG, or PNG.' },
          { status: 400 }
        );
      }
    } else {
      const body = (await req.json()) as {
        kind?: string;
        fileName?: string;
        content?: string;
        extractedPayload?: unknown;
      };
      const reqKind = body.kind === 'lottie' ? 'lottie' : 'html';
      const text = String(body.content || '');
      const byteSize = Buffer.byteLength(text, 'utf8');
      if (byteSize <= 0 || byteSize > MAX_LOADER_ASSET_BYTES) {
        return NextResponse.json({ error: 'Loader content must be between 1 byte and 4 MB.' }, { status: 400 });
      }
      rawBytes = byteSize;
      fileName = String(body.fileName || (reqKind === 'lottie' ? 'loader.json' : 'custom-loader.html')).slice(0, 160);

      if (reqKind === 'lottie') {
        const check = validateLottieJsonText(text);
        if (!check.valid) {
          return NextResponse.json({ error: check.error || 'Invalid Lottie JSON.' }, { status: 400 });
        }
        kind = 'lottie';
        mimeType = 'application/json';
        lottieJson = text;
      } else {
        kind = 'html';
        mimeType = 'text/html';
        htmlContent = text;
        extractedPayload = sanitizeExtractedPayload(body.extractedPayload);
      }
    }

    const hashInput = htmlContent || lottieJson || imageBase64 || String(Date.now());
    const version = crypto.createHash('sha256').update(hashInput).digest('hex').slice(0, 12);

    const db = await getDb();
    const doc: StoredLoaderAssetDoc = {
      _id: LOADER_ASSET_DOC_ID,
      version,
      kind,
      fileName,
      mimeType,
      bytes: rawBytes,
      ...(htmlContent ? { htmlContent } : {}),
      ...(lottieJson ? { lottieJson } : {}),
      ...(imageBase64 ? { imageBase64 } : {}),
      ...(extractedPayload ? { extractedPayload } : {}),
      updatedAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.SETTINGS).replaceOne(
      { _id: LOADER_ASSET_DOC_ID as never },
      doc as never,
      { upsert: true }
    );

    invalidatePublicBrandingCache();
    await bumpSyncVersion(db, 'cms');

    const assetUrl =
      kind === 'html'
        ? `/api/branding/loader-asset?type=html&v=${version}`
        : kind === 'lottie'
        ? `/api/branding/loader-asset?type=lottie&v=${version}`
        : `/api/branding/loader-asset?type=media&v=${version}`;

    return NextResponse.json({
      ok: true,
      version,
      kind,
      fileName,
      bytes: rawBytes,
      assetUrl,
      layerCount: extractedPayload?.layers.length || 0,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to store loader asset' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (!session || !isAdminSession(session)) {
    return NextResponse.json({ error: 'Admin authorization required.' }, { status: 403 });
  }
  try {
    const db = await getDb();
    await db.collection(COLLECTIONS.SETTINGS).deleteOne({ _id: LOADER_ASSET_DOC_ID as never });
    invalidatePublicBrandingCache();
    await bumpSyncVersion(db, 'cms');
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to remove loader asset' },
      { status: 500 }
    );
  }
}
