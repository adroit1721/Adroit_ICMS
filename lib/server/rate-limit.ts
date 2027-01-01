import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from './mongodb';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface StoredRateLimitDoc {
  _id: string;
  count: number;
  resetAtMs: number;
  expiresAt: Date;
}

declare global {
  var __erpRateLimitBuckets: Map<string, RateLimitBucket> | undefined;
  var __erpRateLimitLastCleanup: number | undefined;
}

const MAX_BUCKETS = 10_000;
const CLEANUP_INTERVAL_MS = 60_000;

function getBuckets(): Map<string, RateLimitBucket> {
  if (!globalThis.__erpRateLimitBuckets) {
    globalThis.__erpRateLimitBuckets = new Map<string, RateLimitBucket>();
  }
  return globalThis.__erpRateLimitBuckets;
}

function maybeCleanup(now: number): void {
  const last = globalThis.__erpRateLimitLastCleanup ?? 0;
  if (now - last < CLEANUP_INTERVAL_MS) return;
  globalThis.__erpRateLimitLastCleanup = now;
  const buckets = getBuckets();
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
  if (buckets.size > MAX_BUCKETS) {
    const excess = buckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed++;
      if (removed >= excess) break;
    }
  }
}

export function hashRateLimitKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function evaluateRateLimitResult(
  count: number,
  resetAtMs: number,
  limit: number,
  nowMs: number
): RateLimitResult {
  if (count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
    };
  }
  return {
    allowed: true,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: 0,
  };
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  maybeCleanup(now);

  const buckets = getBuckets();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  buckets.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}

/**
 * Distributed rate limiter backed by MongoDB TTL collection (`rate_limits`).
 * Falls back gracefully to in-memory limiting if the database is temporarily unavailable.
 */
export async function checkRateLimitDistributed(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeWindowMs = Math.max(1_000, Math.floor(windowMs));
  const id = hashRateLimitKey(key);

  try {
    const db = await getDb();
    const col = db.collection<StoredRateLimitDoc>(COLLECTIONS.RATE_LIMITS);

    // Opportunistically purge expired buckets in local-db fallback mode (MongoDB uses TTL index)
    if (Math.random() < 0.02) {
      col.deleteMany({ resetAtMs: { $lte: now } }).catch(() => undefined);
    }

    // If an expired window exists for this key, atomically reset it to count = 1.
    const resetRes = await col.updateOne(
      { _id: id, resetAtMs: { $lte: now } },
      {
        $set: {
          count: 1,
          resetAtMs: now + safeWindowMs,
          expiresAt: new Date(now + safeWindowMs),
        },
      }
    );
    if (resetRes.modifiedCount === 1) {
      return {
        allowed: true,
        remaining: Math.max(0, safeLimit - 1),
        retryAfterSeconds: 0,
      };
    }

    let doc: StoredRateLimitDoc | null = null;
    try {
      doc = await col.findOneAndUpdate(
        { _id: id },
        {
          $inc: { count: 1 },
          $setOnInsert: {
            resetAtMs: now + safeWindowMs,
            expiresAt: new Date(now + safeWindowMs),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (err) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        doc = await col.findOneAndUpdate(
          { _id: id },
          { $inc: { count: 1 } },
          { returnDocument: 'after' }
        );
      } else {
        throw err;
      }
    }

    if (!doc) {
      return checkRateLimit(key, safeLimit, safeWindowMs);
    }

    // Guard against exact-boundary race where doc expired between updateOne and findOneAndUpdate
    if (doc.resetAtMs <= now) {
      await col.updateOne(
        { _id: id },
        {
          $set: {
            count: 1,
            resetAtMs: now + safeWindowMs,
            expiresAt: new Date(now + safeWindowMs),
          },
        }
      );
      return {
        allowed: true,
        remaining: Math.max(0, safeLimit - 1),
        retryAfterSeconds: 0,
      };
    }

    return evaluateRateLimitResult(doc.count, doc.resetAtMs, safeLimit, now);
  } catch {
    return checkRateLimit(key, safeLimit, safeWindowMs);
  }
}

export function rateLimitResponse(retryAfterSeconds: number, message?: string): NextResponse {
  return NextResponse.json(
    {
      error:
        message ||
        `Too many requests. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'} and try again.`,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSeconds),
      },
    }
  );
}
