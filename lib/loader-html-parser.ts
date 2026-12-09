import type { ExtractedLoaderLayer, ExtractedLoaderPayload } from './types';

const SAFE_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeLayerImageSrc(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function hasUnsafeCssToken(css: string): boolean {
  const lower = css.toLowerCase();
  return (
    lower.includes('expression(') ||
    lower.includes('@import') ||
    lower.includes('javascript:') ||
    lower.includes('behavior:') ||
    lower.includes('-moz-binding') ||
    lower.includes('url(') ||
    lower.includes('</style')
  );
}

/**
 * Extracts @keyframes blocks safely for scoped style injection.
 */
export function extractSafeKeyframesCss(styleText: string): string {
  if (!styleText) return '';
  const blocks: string[] = [];
  const regex = /@keyframes\s+[A-Za-z0-9_-]+\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(styleText)) !== null) {
    const startIdx = match.index;
    let depth = 0;
    let endIdx = -1;
    for (let i = startIdx; i < styleText.length; i++) {
      if (styleText[i] === '{') depth++;
      else if (styleText[i] === '}') {
        depth--;
        if (depth === 0) {
          endIdx = i + 1;
          break;
        }
      }
    }
    if (endIdx > startIdx) {
      const block = styleText.slice(startIdx, endIdx).trim();
      if (!hasUnsafeCssToken(block)) {
        blocks.push(block);
      }
    }
  }
  return blocks.join('\n');
}

function parseCssDeclarations(ruleBody: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const part of ruleBody.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (prop && val && !hasUnsafeCssToken(val)) {
      decls[prop] = val;
    }
  }
  return decls;
}

function stripAtBlocks(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    if (css[i] === '@') {
      const braceIdx = css.indexOf('{', i);
      const semiIdx = css.indexOf(';', i);
      if (semiIdx !== -1 && (braceIdx === -1 || semiIdx < braceIdx)) {
        i = semiIdx + 1;
        continue;
      }
      if (braceIdx !== -1) {
        let depth = 0;
        let j = braceIdx;
        for (; j < css.length; j++) {
          if (css[j] === '{') depth++;
          else if (css[j] === '}') {
            depth--;
            if (depth === 0) {
              j++;
              break;
            }
          }
        }
        i = j;
        continue;
      }
    }
    out += css[i];
    i++;
  }
  return out;
}

function extractClassRules(styleText: string): Map<string, Record<string, string>> {
  const map = new Map<string, Record<string, string>>();
  const stripped = stripAtBlocks(styleText);

  const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = ruleRe.exec(stripped)) !== null) {
    const selectorGroup = match[1].trim();
    const body = match[2].trim();
    const decls = parseCssDeclarations(body);
    for (const sel of selectorGroup.split(',')) {
      const s = sel.trim();
      if (/^\.[A-Za-z0-9_-]+$/.test(s)) {
        const clsName = s.slice(1);
        map.set(clsName, { ...(map.get(clsName) || {}), ...decls });
      }
    }
  }
  return map;
}

/**
 * Parses an HTML loader document in the browser using DOMParser and extracts
 * safe animated <img> layers + @keyframes CSS without executing any scripts.
 */
export function parseHtmlLoaderLayers(html: string): ExtractedLoaderPayload | null {
  if (typeof window === 'undefined' || !html?.trim()) return null;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const styleEls = Array.from(doc.querySelectorAll('style'));
    const fullCss = styleEls.map((el) => el.textContent || '').join('\n');

    const keyframesCss = extractSafeKeyframesCss(fullCss);
    const classRules = extractClassRules(fullCss);

    const imgEls = Array.from(doc.querySelectorAll('img'));
    if (imgEls.length === 0) return null;

    const layers: ExtractedLoaderLayer[] = [];
    for (let i = 0; i < imgEls.length; i++) {
      const img = imgEls[i];
      const src = (img.getAttribute('src') || '').trim();
      if (!isSafeLayerImageSrc(src)) continue;

      const classList = Array.from(img.classList);
      const mergedStyles: Record<string, string> = {};
      for (const cls of classList) {
        const rule = classRules.get(cls);
        if (rule) {
          Object.assign(mergedStyles, rule);
        }
      }

      const zIndexRaw = parseInt(mergedStyles['z-index'] || String(i), 10);
      layers.push({
        id: `layer-${i}`,
        className: classList.join(' ') || `layer-${i}`,
        zIndex: Number.isFinite(zIndexRaw) ? zIndexRaw : i,
        src,
        alt: (img.getAttribute('alt') || '').trim(),
        transformOrigin: mergedStyles['transform-origin'],
        animation: mergedStyles['animation'],
        opacity: mergedStyles['opacity'],
        filter: mergedStyles['filter'],
      });
    }

    if (layers.length === 0) return null;

    let aspectRatio = '1 / 1';
    for (const [cls, decls] of classRules.entries()) {
      if (decls['aspect-ratio'] && (cls.includes('loader') || cls.includes('logo') || cls.includes('stage'))) {
        aspectRatio = decls['aspect-ratio'];
        break;
      }
    }
    if (aspectRatio === '1 / 1') {
      for (const decls of classRules.values()) {
        if (decls['aspect-ratio']) {
          aspectRatio = decls['aspect-ratio'];
          break;
        }
      }
    }

    let backgroundColor: string | undefined;
    const bodyBgMatch = fullCss.match(/body\s*\{[^}]*background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,8})/i);
    if (bodyBgMatch?.[1]) {
      backgroundColor = bodyBgMatch[1];
    }

    return {
      aspectRatio,
      backgroundColor,
      keyframesCss,
      layers,
    };
  } catch {
    return null;
  }
}

export function validateLottieJsonText(rawText: string): { valid: boolean; error?: string } {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Lottie file must be a JSON object.' };
    }
    if (!Array.isArray(parsed.layers) || typeof parsed.v !== 'string') {
      return {
        valid: false,
        error: 'JSON file does not appear to be a valid Lottie animation (missing v / layers).',
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: 'Invalid JSON syntax in Lottie file.' };
  }
}
