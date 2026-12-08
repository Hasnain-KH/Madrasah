import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

let connectionPromise = null;

export async function connectDB(uri = env.mongoUri) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!connectionPromise) {
    connectionPromise =
      mongoose.connection.readyState === 2
        ? mongoose.connection.asPromise()
        : mongoose
            .connect(uri, {
              maxPoolSize: 10,
              minPoolSize: 0,
              serverSelectionTimeoutMS: 10000,
            })
            .then(() => mongoose.connection);
  }

  const pending = connectionPromise;
  try {
    return await pending;
  } finally {
    if (connectionPromise === pending) connectionPromise = null;
  }
}

export async function disconnectDB() {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } finally {
    connectionPromise = null;
  }
}

export async function clearDatabase() {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
}
