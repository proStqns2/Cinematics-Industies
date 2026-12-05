/* ============================================================================
 * SI-STUDIO BACKEND — SLIDING-WINDOW RATE LIMITER & SECURITY HEADERS (V5 §9/12)
 * Web-standard (sans dépendance node:*), mémoire bornée (purge automatique).
 * ========================================================================== */

export interface RateLimitOptions {
  windowMs?: number; // défaut : 60 000 ms (1 min)
  maxRequests?: number; // défaut : 120 req/min par client
  maxTrackedKeys?: number; // défaut : 2 000 (anti-DoS mémoire)
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxTrackedKeys: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(opts: RateLimitOptions = {}) {
    this.windowMs = opts.windowMs ?? 60_000;
    this.maxRequests = opts.maxRequests ?? 120;
    this.maxTrackedKeys = opts.maxTrackedKeys ?? 2000;
  }

  check(key: string, nowMs = Date.now()): RateLimitDecision {
    const cutoff = nowMs - this.windowMs;
    const raw = this.buckets.get(key) ?? [];
    const active = raw.filter((t) => t > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? nowMs;
      const resetAtMs = oldest + this.windowMs;
      const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
      this.buckets.set(key, active);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        retryAfterSec,
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);

    // Purge préventive si le nombre de clés suivies dépasse le plafond
    if (this.buckets.size > this.maxTrackedKeys) {
      for (const [k, stamps] of this.buckets.entries()) {
        if (stamps.length === 0 || stamps[stamps.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
        if (this.buckets.size <= this.maxTrackedKeys * 0.8) break;
      }
      if (this.buckets.size > this.maxTrackedKeys) {
        const firstKey = this.buckets.keys().next().value;
        if (firstKey) this.buckets.delete(firstKey);
      }
    }

    const oldest = active[0] ?? nowMs;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetAtMs: oldest + this.windowMs,
      retryAfterSec: 0,
    };
  }

  headers(decision: RateLimitDecision): Record<string, string> {
    return {
      'X-RateLimit-Limit': String(decision.limit),
      'X-RateLimit-Remaining': String(decision.remaining),
      'X-RateLimit-Reset': String(Math.ceil(decision.resetAtMs / 1000)),
      ...(decision.allowed ? {} : { 'Retry-After': String(decision.retryAfterSec) }),
    };
  }

  reset(key?: string): void {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }

  size(): number {
    return this.buckets.size;
  }
}

/**
 * Extrait un identifiant client sûr pour le rate limiting sans jamais logger de secrets.
 */
export function extractClientKey(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim().slice(0, 64) || 'unknown';
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim().slice(0, 64);
  const clientId = req.headers.get('x-si-client-id');
  if (clientId) return `cli:${clientId.trim().slice(0, 48)}`;
  return 'local-default';
}

/**
 * En-têtes de sécurité HTTP sobres conformes aux bonnes pratiques OWASP.
 */
export const SI_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
  'X-Powered-By': 'SI-Studio (RYAD YAZIDI)',
};

/**
 * Masque tout jeton ou clé API potentielle avant écriture dans un journal.
 */
export function redactSecrets(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/sk-[0-9A-Za-z]{16,}/g, '[REDACTED_KEY]');
}
