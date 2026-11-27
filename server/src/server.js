import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';

async function start() {
  try {
    await connectDB();
    const app = createApp();
    const server = app.listen(env.port, env.host, () => {
      // eslint-disable-next-line no-console
      console.log(`Madrasa API listening on http://${env.host}:${env.port}`);
    });

    const shutdown = async (signal) => {
      // eslint-disable-next-line no-console
      console.log(`${signal} received — shutting down gracefully`);
      server.close(async () => {
        const { disconnectDB } = await import('./config/db.js');
        await disconnectDB();
        process.exit(0);
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();
