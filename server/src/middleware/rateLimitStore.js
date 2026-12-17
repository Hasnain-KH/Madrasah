import { createHash } from 'node:crypto';

const INCREMENT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return { count, redis.call('PTTL', KEYS[1]) }
`;

const DECREMENT_SCRIPT = `
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count > 0 then
  return redis.call('DECR', KEYS[1])
end
return 0
`;

export class UpstashRateLimitStore {
  constructor({ url, token, keyPrefix, prefix, fetchImpl = globalThis.fetch, timeoutMs = 2000 }) {
    const endpoint = new URL(url);
    if (
      endpoint.protocol !== 'https:' ||
      endpoint.username ||
      endpoint.password ||
      endpoint.pathname !== '/' ||
      endpoint.search ||
      endpoint.hash
    ) {
      throw new Error('Upstash Redis REST URL must be an HTTPS origin without credentials or extra path data');
    }
    if (!token || !prefix || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(prefix)) {
      throw new Error('Upstash Redis REST token and valid rate-limit prefix are required');
    }
    if (!/^madrasah:[A-Za-z0-9][A-Za-z0-9:_-]{0,118}$/.test(keyPrefix || '')) {
      throw new Error('REDIS_KEY_PREFIX must start with madrasah: and contain a valid namespace');
    }

    this.url = endpoint.toString().replace(/\/$/, '');
    this.token = token;
    this.keyPrefix = keyPrefix;
    this.prefix = prefix;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.windowMs = 15 * 60 * 1000;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  getKey(key) {
    const digest = createHash('sha256').update(String(key)).digest('hex');
    return `${this.keyPrefix}:ratelimit:${this.prefix}:${digest}`;
  }

  async command(args) {
    const response = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('Upstash Redis rate-limit response was not valid JSON');
    }
    if (!response.ok || payload?.error || !Object.hasOwn(payload || {}, 'result')) {
      throw new Error('Upstash Redis rate-limit request failed');
    }
    return payload.result;
  }

  async increment(key) {
    const result = await this.command([
      'EVAL',
      INCREMENT_SCRIPT,
      '1',
      this.getKey(key),
      String(this.windowMs),
    ]);
    const totalHits = Number(result?.[0]);
    const ttl = Number(result?.[1]);
    if (!Number.isSafeInteger(totalHits) || totalHits < 1 || !Number.isFinite(ttl) || ttl < 0) {
      throw new Error('Upstash Redis returned invalid rate-limit state');
    }
    return { totalHits, resetTime: new Date(Date.now() + ttl) };
  }

  async decrement(key) {
    try {
      await this.command(['EVAL', DECREMENT_SCRIPT, '1', this.getKey(key)]);
    } catch (error) {
      // The response has already been sent; retaining the hit is conservative.
      // Report the cleanup failure rather than creating an unhandled rejection.
      console.error('[rate-limit] failed to decrement a successful request', error);
    }
  }

  async resetKey(key) {
    await this.command(['DEL', this.getKey(key)]);
  }
}
