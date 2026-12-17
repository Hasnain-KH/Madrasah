import { jest } from '@jest/globals';
import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { UpstashRateLimitStore } from '../src/middleware/rateLimitStore.js';

afterEach(() => {
  jest.restoreAllMocks();
});

function createSharedRedisFetch(calls = []) {
  const counters = new Map();
  const expirations = new Map();
  return async (_url, options) => {
    const [command, script, , key, windowMs] = JSON.parse(options.body);
    if (command !== 'EVAL' || !script.includes("redis.call('INCR'")) {
      throw new Error('Unexpected Redis command');
    }
    calls.push({ key, script, windowMs });

    const now = Date.now();
    let count = counters.get(key) || 0;
    if (!expirations.has(key) || expirations.get(key) <= now) count = 0;
    count += 1;
    counters.set(key, count);
    if (count === 1) expirations.set(key, now + Number(windowMs));
    const ttl = Math.max(expirations.get(key) - Date.now(), 0);
    return {
      ok: true,
      json: async () => ({ result: [count, ttl] }),
    };
  };
}

describe('Upstash rate-limit store', () => {
  it('shares atomic hit counts between separate serverless store instances', async () => {
    const calls = [];
    const fetchImpl = createSharedRedisFetch(calls);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(100_000);
    const options = {
      url: 'https://redis.example.test',
      token: 'test-token',
      keyPrefix: 'madrasah:preview',
      prefix: 'api',
      fetchImpl,
    };
    const firstInstance = new UpstashRateLimitStore(options);
    const secondInstance = new UpstashRateLimitStore(options);
    firstInstance.init({ windowMs: 60_000 });
    secondInstance.init({ windowMs: 60_000 });

    const first = await firstInstance.increment('203.0.113.8');
    clock.mockReturnValue(110_000);
    const second = await secondInstance.increment('203.0.113.8');

    expect(first.totalHits).toBe(1);
    expect(second.totalHits).toBe(2);
    expect(second.resetTime).toBeInstanceOf(Date);
    expect(first.resetTime.getTime()).toBe(160_000);
    expect(second.resetTime.getTime()).toBe(160_000);
    expect(firstInstance.getKey('203.0.113.8')).toMatch(/^madrasah:preview:ratelimit:api:/);
    expect(calls[0].key).toBe(calls[1].key);
    expect(calls[0].script).toContain("if count == 1 then");
    expect(calls[0].script).toContain("redis.call('PEXPIRE', KEYS[1], ARGV[1])");
    expect(calls[0].windowMs).toBe('60000');
  });

  it('isolates app environments and each rate-limit class in the Redis key', () => {
    const createStore = (keyPrefix, prefix) =>
      new UpstashRateLimitStore({
        url: 'https://redis.example.test',
        token: 'test-token',
        keyPrefix,
        prefix,
        fetchImpl: async () => {},
      });
    const keys = [
      createStore('madrasah:preview', 'api').getKey('203.0.113.8'),
      createStore('madrasah:preview', 'auth').getKey('203.0.113.8'),
      createStore('madrasah:preview', 'sensitive').getKey('203.0.113.8'),
      createStore('madrasah:production', 'api').getKey('203.0.113.8'),
    ];

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((key) => key.startsWith('madrasah:'))).toBe(true);
    expect(() => createStore('schoolflow:production', 'api')).toThrow('REDIS_KEY_PREFIX must start with madrasah:');
  });

  it('rejects provider errors instead of failing open', async () => {
    const store = new UpstashRateLimitStore({
      url: 'https://redis.example.test',
      token: 'test-token',
      keyPrefix: 'madrasah:preview',
      prefix: 'auth',
      fetchImpl: async () => ({
        ok: false,
        json: async () => ({ error: 'unavailable' }),
      }),
    });

    await expect(store.increment('203.0.113.8')).rejects.toThrow(
      'Upstash Redis rate-limit request failed',
    );
  });

  it('blocks requests when the configured store is unavailable', async () => {
    const app = express();
    app.use(rateLimit({
      limit: 10,
      store: {
        increment: async () => {
          throw new Error('Redis unavailable');
        },
        decrement: async () => {},
        resetKey: async () => {},
      },
      passOnStoreError: false,
    }));
    app.get('/', (_req, res) => res.sendStatus(200));
    app.use((error, _req, res, _next) => res.status(503).json({ error: error.message }));

    const response = await request(app).get('/');
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('Redis unavailable');
  });
});
