import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { UpstashRateLimitStore } from '../src/middleware/rateLimitStore.js';

function createSharedRedisFetch() {
  const counters = new Map();
  return async (_url, options) => {
    const [command, script, , key, windowMs] = JSON.parse(options.body);
    if (command !== 'EVAL' || !script.includes("redis.call('INCR'")) {
      throw new Error('Unexpected Redis command');
    }

    const count = (counters.get(key) || 0) + 1;
    counters.set(key, count);
    return {
      ok: true,
      json: async () => ({ result: [count, Number(windowMs)] }),
    };
  };
}

describe('Upstash rate-limit store', () => {
  it('shares atomic hit counts between separate serverless store instances', async () => {
    const fetchImpl = createSharedRedisFetch();
    const options = {
      url: 'https://redis.example.test',
      token: 'test-token',
      prefix: 'api',
      fetchImpl,
    };
    const firstInstance = new UpstashRateLimitStore(options);
    const secondInstance = new UpstashRateLimitStore(options);
    firstInstance.init({ windowMs: 60_000 });
    secondInstance.init({ windowMs: 60_000 });

    const first = await firstInstance.increment('203.0.113.8');
    const second = await secondInstance.increment('203.0.113.8');

    expect(first.totalHits).toBe(1);
    expect(second.totalHits).toBe(2);
    expect(second.resetTime).toBeInstanceOf(Date);
  });

  it('rejects provider errors instead of failing open', async () => {
    const store = new UpstashRateLimitStore({
      url: 'https://redis.example.test',
      token: 'test-token',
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
