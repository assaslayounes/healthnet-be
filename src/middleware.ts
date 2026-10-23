import 'express-async-errors';
import type { Request, Response, NextFunction } from 'express';
import { ZodError, type ZodTypeAny } from 'zod';
import rateLimit from 'express-rate-limit';
export class HttpError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) { super(code); }
}
export const validate = (schema: ZodTypeAny, where: 'body' | 'query' | 'params' = 'body') =>
  (req: Request, _res: Response, next: NextFunction) => {
    const r = schema.safeParse(req[where]);
    if (!r.success) return next(new HttpError(400, 'validation_error', r.error.flatten()));
    (req as any)[where] = r.data; next();
  };
export const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, skip: () => process.env.NODE_ENV === 'test' });
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.code, details: err.details });
  if (err instanceof ZodError) return res.status(400).json({ error: 'validation_error', details: err.flatten() });
  if ((err as any)?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'file_too_large' });
  console.error(err);
  res.status(500).json({ error: 'internal_error' });
}
