import type { MiddlewareHandler } from 'hono';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();
const MAX_BUCKETS = 5000;

function cleanupExpired(now: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
  if (buckets.size >= MAX_BUCKETS) {
    buckets.clear();
  }
}

type HeaderGetter = { get(name: string): string | null | undefined };

export function extractClientIp(headers: HeaderGetter): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

export function checkRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
  now?: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = params.now ?? Date.now();
  cleanupExpired(now);

  const existing = buckets.get(params.key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(params.key, { count: 1, resetAt: now + params.windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, params.maxRequests - 1),
      retryAfterSeconds: Math.ceil(params.windowMs / 1000),
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, params.maxRequests - existing.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  return {
    allowed: existing.count <= params.maxRequests,
    remaining,
    retryAfterSeconds,
  };
}

export function clearRateLimitBuckets() {
  buckets.clear();
}

export function rateLimitMiddleware(options: {
  namespace: string;
  maxRequests: number;
  windowMs: number;
  keySuffix?: (headers: HeaderGetter) => string;
}): MiddlewareHandler {
  return async (c, next) => {
    const suffix = options.keySuffix
      ? options.keySuffix(c.req.raw.headers)
      : extractClientIp(c.req.raw.headers);
    const result = checkRateLimit({
      key: `${options.namespace}:${suffix}`,
      maxRequests: options.maxRequests,
      windowMs: options.windowMs,
    });

    if (!result.allowed) {
      c.header('Retry-After', String(result.retryAfterSeconds));
      return c.json({ error: 'Too many requests. Please wait a moment and try again.' }, 429);
    }

    await next();
  };
}
