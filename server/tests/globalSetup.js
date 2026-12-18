import { MongoMemoryServer } from 'mongodb-memory-server';

// One MongoDB instance is shared by every test suite to avoid repeated binary downloads.
export default async function globalSetup() {
  const server = await MongoMemoryServer.create({
    // Allow a cold MongoDB process to initialize on slower test volumes.
    instance: { launchTimeout: 120_000 },
    binary: { version: process.env.MONGOMS_VERSION || '8.2.6' },
  });
  globalThis.__MONGOD__ = server;
  process.env.MONGOMS_URI = server.getUri();
}
