export class ApiError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const badRequest = (message, details) => new ApiError(400, message, details);
export const payloadTooLarge = (message = 'Request payload is too large') => new ApiError(413, message);
export const unauthorized = (message = 'Authentication required') => new ApiError(401, message);
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new ApiError(403, message);
export const notFound = (message = 'Resource not found') => new ApiError(404, message);
export const conflict = (message, details) => new ApiError(409, message, details);
export const unavailable = (message = 'Required external service is not configured') =>
  new ApiError(503, message);
