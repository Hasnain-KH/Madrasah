import mongoose from 'mongoose';
import { createApp } from '../src/app.js';

function assertLoopbackMongoUri(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('Tests require a MongoMemoryServer URI on loopback');
  }
  if (parsed.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Tests require a MongoMemoryServer URI on loopback');
  }
}

beforeAll(async () => {
  assertLoopbackMongoUri(process.env.MONGOMS_URI);
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGOMS_URI, { maxPoolSize: 10 });
  }
  global.__app__ = createApp();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});
