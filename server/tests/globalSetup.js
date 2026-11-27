import { MongoMemoryServer } from 'mongodb-memory-server';

// One MongoDB instance is shared by every test suite to avoid repeated binary downloads.
export default async function globalSetup() {
  if (process.env.MONGOMS_URI) return;
  const server = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION || '8.2.6' },
  });
  globalThis.__MONGOD__ = server;
  process.env.MONGOMS_URI = server.getUri();
}
