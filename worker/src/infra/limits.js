/**
 * Limitadores contra abuso, por instância do Worker: taxa de requisições e
 * streams de áudio simultâneos por IP. (Proteção extra pode ser ligada no
 * painel do Cloudflare: Security > WAF > Rate limiting rules.)
 */

export class RateLimiter {
  constructor(maxRequests, windowMs, maxTrackedIps, now = () => Date.now()) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.maxTrackedIps = maxTrackedIps;
    this.now = now;
    this.buckets = new Map();
  }

  /** Registra a requisição e informa se o IP passou do limite. */
  isLimited(ip) {
    const now = this.now();
    const hits = (this.buckets.get(ip) || []).filter((t) => now - t < this.windowMs);
    const limited = hits.length >= this.maxRequests;
    if (!limited) hits.push(now);
    this.buckets.set(ip, hits);
    if (this.buckets.size > this.maxTrackedIps) this._evictIdle(now);
    return limited;
  }

  _evictIdle(now) {
    for (const [ip, hits] of this.buckets) {
      if (!hits.length || now - hits[hits.length - 1] > this.windowMs) this.buckets.delete(ip);
    }
  }
}

export class StreamSlots {
  constructor(maxPerIp) {
    this.maxPerIp = maxPerIp;
    this.byIp = new Map();
  }

  acquire(ip) {
    const open = this.byIp.get(ip) || 0;
    if (open >= this.maxPerIp) return false;
    this.byIp.set(ip, open + 1);
    return true;
  }

  release(ip) {
    const remaining = (this.byIp.get(ip) || 0) - 1;
    if (remaining <= 0) this.byIp.delete(ip);
    else this.byIp.set(ip, remaining);
  }
}
