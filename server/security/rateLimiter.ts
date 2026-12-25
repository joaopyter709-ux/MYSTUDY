interface WindowBucket {
  hits: number[];
}

interface LockoutRecord {
  failures: number[];
  lockedUntil: number;
}

/**
 * In-memory sliding window rate limiter to defend against automated request abuse.
 */
export function createSlidingWindowLimiter(params: {
  windowMs: number;
  maxRequests: number;
}) {
  const buckets = new Map<string, WindowBucket>();

  return {
    check(key: string): { allowed: boolean; remaining: number; retryAfterSec: number } {
      const now = Date.now();
      const cutoff = now - params.windowMs;
      const current = buckets.get(key) ?? { hits: [] };
      const recentHits = current.hits.filter((ts) => ts > cutoff);

      if (recentHits.length >= params.maxRequests) {
        const oldest = recentHits[0];
        const retryAfterSec = Math.max(1, Math.ceil((oldest + params.windowMs - now) / 1000));
        buckets.set(key, { hits: recentHits });
        return { allowed: false, remaining: 0, retryAfterSec };
      }

      recentHits.push(now);
      buckets.set(key, { hits: recentHits });

      // Periodic housekeeping to prevent unbounded map growth
      if (buckets.size > 2000) {
        for (const [k, v] of buckets.entries()) {
          if (v.hits.every((ts) => ts <= cutoff)) {
            buckets.delete(k);
          }
        }
      }

      return {
        allowed: true,
        remaining: Math.max(0, params.maxRequests - recentHits.length),
        retryAfterSec: 0,
      };
    },
  };
}

/**
 * Brute-force lockout guard for repeated unauthorized or failed authentication attempts.
 */
export function createLockoutGuard(params: {
  maxFailures: number;
  failureWindowMs: number;
  lockoutDurationMs: number;
}) {
  const records = new Map<string, LockoutRecord>();

  return {
    getLockStatus(key: string): { locked: boolean; retryAfterSec: number } {
      const now = Date.now();
      const record = records.get(key);
      if (!record || record.lockedUntil <= now) return { locked: false, retryAfterSec: 0 };
      return {
        locked: true,
        retryAfterSec: Math.max(1, Math.ceil((record.lockedUntil - now) / 1000)),
      };
    },
    recordFailure(key: string): { newlyLocked: boolean; retryAfterSec: number } {
      const now = Date.now();
      const cutoff = now - params.failureWindowMs;
      const existing = records.get(key) ?? { failures: [], lockedUntil: 0 };
      const recentFailures = existing.failures.filter((ts) => ts > cutoff);
      recentFailures.push(now);

      if (recentFailures.length >= params.maxFailures) {
        const lockedUntil = now + params.lockoutDurationMs;
        records.set(key, { failures: [], lockedUntil });
        return {
          newlyLocked: true,
          retryAfterSec: Math.max(1, Math.ceil(params.lockoutDurationMs / 1000)),
        };
      }

      records.set(key, { failures: recentFailures, lockedUntil: existing.lockedUntil });
      return { newlyLocked: false, retryAfterSec: 0 };
    },
    reset(key: string): void {
      records.delete(key);
    },
  };
}
