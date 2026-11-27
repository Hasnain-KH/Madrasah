import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

function handleCastError(error) {
  return new ApiError(400, `Invalid value for ${error.path}`);
}

function handleDuplicate(error) {
  const field = Object.keys(error.keyPattern || {})[0] || 'field';
  return new ApiError(409, `A record with this ${field} already exists`);
}

function handleValidation(error) {
  const details = Object.values(error.errors || {}).map((item) => ({
    field: item.path,
    message: item.message,
  }));
  return new ApiError(400, 'Validation failed', details);
}

export function notFoundHandler(req, _res, next) {
  const error = new ApiError(404, `Route ${req.method} ${req.originalUrl} not found`);
  next(error);
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, _next) {
  let normalized = error;

  if (error instanceof ApiError) normalized = error;
  else if (error.name === 'CastError') normalized = handleCastError(error);
  else if (error.code === 11000) normalized = handleDuplicate(error);
  else if (error.name === 'ValidationError') normalized = handleValidation(error);
  else if (error.type === 'entity.parse.failed') normalized = new ApiError(400, 'Malformed JSON body');
  else normalized = new ApiError(500, env.isProduction ? 'Internal server error' : error.message || 'Internal server error');

  if (normalized.statusCode >= 500 && !env.isTest) {
    // eslint-disable-next-line no-console
    console.error('[error]', req.method, req.originalUrl, error);
  }

  const body = {
    success: false,
    error: {
      message: normalized.message,
      ...(normalized.details ? { details: normalized.details } : {}),
      ...(!env.isProduction && normalized.statusCode >= 500 && error.stack ? { stack: error.stack } : {}),
    },
  };

  res.status(normalized.statusCode || 500).json(body);
}
