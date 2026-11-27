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
// يتحقق من الرمز ثم من أن الحساب ما زال موجوداً (فالحساب المحذوف يفقد دخوله فوراً) ويأخذ الدور من القاعدة.
// رمز غير صالح أو حساب غير موجود => 401. أما عطل القاعدة فيمرّ كخطأ حقيقي (500 مع تسجيل) ولا يُخفى كأنه فشل مصادقة.
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  let payload: Payload;
  try { payload = jwt.verify(req.headers.authorization?.replace('Bearer ', '') || '', env.JWT_SECRET) as Payload; }
  catch { return next(new HttpError(401, 'unauthorized')); }
  let user: Payload | null = null;
  try {
    const [r]: any = await pool.query('SELECT role FROM users WHERE id=?', [payload.id]);
    if (r[0]) user = { id: payload.id, role: r[0].role };
  } catch (e) { return next(e); }
  if (!user) return next(new HttpError(401, 'unauthorized'));
  (req as AuthedRequest).user = user;
  next();
}
export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  roles.includes((req as AuthedRequest).user.role) ? next() : next(new HttpError(403, 'forbidden'));
