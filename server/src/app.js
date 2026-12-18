import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { env } from './config/env.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import routes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { connectDB } from './config/db.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { forbidden } from './utils/apiError.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxyHops);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        if (!env.isProduction) return callback(null, true);
        return callback(forbidden('Origin is not allowed'));
      },
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  if (!env.isTest) app.use('/api', apiLimiter);
  app.use(
    '/api',
    asyncHandler(async (_req, _res, next) => {
      await connectDB();
      next();
    }),
  );
  app.use('/api', routes);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

// Vercel invokes this module's default export as the HTTP request handler.
export default createApp();
