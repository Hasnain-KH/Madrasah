import { ZodError } from 'zod';
import { badRequest } from '../utils/apiError.js';

// Validates and normalises a request segment against a Zod schema.
export const validate = (schema, target = 'body') => (req, _res, next) => {
  try {
    const parsed = schema.parse(req[target]);
    req[target] = parsed;
    next();
  } catch (error) {
    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        field: issue.path.join('.') || target,
        message: issue.message,
      }));
      return next(badRequest('Validation failed', details));
    }
    next(error);
  }
};
