/**
 * Pure IP & IPv4 CIDR allowlist matcher for optional bank/gateway webhook hardening.
 * Has zero framework imports so it is directly testable under Node's test runner.
 */

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    value = ((value << 8) >>> 0) + n;
  }
  return value >>> 0;
}

function normalizeIp(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

export function parseAllowedIpList(rawEnv?: string | null): string[] {
  if (!rawEnv || !rawEnv.trim()) return [];
  return rawEnv
    .split(/[\s,;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function matchesIpOrCidr(clientIpRaw: string, ruleRaw: string): boolean {
  const clientIp = normalizeIp(clientIpRaw);
  const rule = normalizeIp(ruleRaw);
  if (!clientIp || !rule) return false;
  if (clientIp === rule) return true;

  if (rule.includes('/')) {
    const [networkStr, prefixStr] = rule.split('/');
    if (!/^\d{1,2}$/.test(prefixStr || '')) return false;
    const prefix = Number(prefixStr);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
    const networkInt = parseIpv4ToInt(networkStr);
    const clientInt = parseIpv4ToInt(clientIp);
    if (networkInt === null || clientInt === null) return false;
    if (prefix === 0) return true;
    const mask = (0xffffffff << (32 - prefix)) >>> 0;
    return (clientInt & mask) === (networkInt & mask);
  }

  return false;
}

/**
 * Checks whether an incoming webhook IP is allowed by the configured allowlist.
 * If no allowlist is configured (empty array), returns true so signature/server verification
 * governs access without breaking dynamic cloud environments.
 */
export function isIpAllowed(clientIp: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  if (!clientIp || clientIp === 'unknown') return false;
  return allowlist.some((rule) => matchesIpOrCidr(clientIp, rule));
}
