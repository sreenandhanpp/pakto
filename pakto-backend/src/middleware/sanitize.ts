import type { NextFunction, Request, Response } from 'express';
import { sanitizeMongoObject } from '../utils/security.js';

export function sanitizeRequest(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeMongoObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeMongoObject(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeMongoObject(req.params);
  }
  next();
}
