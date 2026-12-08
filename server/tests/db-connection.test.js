import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('serverless database connection reuse', () => {
  it('shares a pending connection attempt across concurrent requests', async () => {
    await disconnectDB();
    const connect = jest.spyOn(mongoose, 'connect');

    const [first, second] = await Promise.all([
      connectDB(process.env.MONGOMS_URI),
      connectDB(process.env.MONGOMS_URI),
    ]);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(first).toBe(mongoose.connection);
    expect(second).toBe(mongoose.connection);
  });

  it('clears a rejected attempt so a later request can reconnect', async () => {
    await disconnectDB();
    const connect = jest.spyOn(mongoose, 'connect').mockRejectedValueOnce(new Error('temporary failure'));

    await expect(connectDB(process.env.MONGOMS_URI)).rejects.toThrow('temporary failure');
    expect(connect).toHaveBeenCalledTimes(1);

    connect.mockRestore();
    await expect(connectDB(process.env.MONGOMS_URI)).resolves.toBe(mongoose.connection);
  });
});
