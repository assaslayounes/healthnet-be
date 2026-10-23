import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { env } from './env.js';
import { HttpError } from './middleware.js';
import { pool } from './db.js';
export type Role = 'patient' | 'doctor' | 'dentist' | 'pharmacy' | 'lab' | 'admin';
export type Payload = { id: number; role: Role };
export type AuthedRequest = Request & { user: Payload };
export const PROVIDER_ROLES: Role[] = ['doctor', 'dentist', 'pharmacy', 'lab'];
export const sign = (p: Payload) => jwt.sign(p, env.JWT_SECRET, { expiresIn: '7d' });
// يتحقق من الرمز ثم من أن الحساب ما زال موجوداً (فالحساب المحذوف يفقد دخوله فوراً) ويأخذ الدور من القاعدة
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  let user: Payload | null = null;
  try {
    const p = jwt.verify(req.headers.authorization?.replace('Bearer ', '') || '', env.JWT_SECRET) as Payload;
    const [r]: any = await pool.query('SELECT role FROM users WHERE id=?', [p.id]);
    if (r[0]) user = { id: p.id, role: r[0].role };
  } catch { /* رمز غير صالح */ }
  if (!user) return next(new HttpError(401, 'unauthorized'));
  (req as AuthedRequest).user = user;
  next();
}
export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  roles.includes((req as AuthedRequest).user.role) ? next() : next(new HttpError(403, 'forbidden'));
