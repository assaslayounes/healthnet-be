import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { env } from '../env.js';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
import { storage } from '../storage/index.js';
export const admin = Router();
const guard = [requireAuth, requireRole('admin')];
const idParam = z.object({ id: z.coerce.number().int().positive() });

admin.get('/admin/stats', ...guard, async (_req, res) => {
  const [r]: any = await pool.query(`SELECT
    (SELECT COUNT(*) FROM users WHERE role='patient') AS patients,
    (SELECT COUNT(*) FROM providers WHERE type='doctor') AS doctors, (SELECT COUNT(*) FROM providers WHERE type='dentist') AS dentists,
    (SELECT COUNT(*) FROM providers WHERE type='pharmacy') AS pharmacies, (SELECT COUNT(*) FROM providers WHERE type='lab') AS labs,
    (SELECT COUNT(*) FROM appointments) AS appointments, (SELECT COUNT(*) FROM requests) AS requests, (SELECT COUNT(*) FROM documents) AS documents`);
  res.json(r[0]);
});

admin.get('/admin/users', ...guard, validate(z.object({
  role: z.enum(['patient', 'doctor', 'dentist', 'pharmacy', 'lab', 'admin']).optional(), q: z.string().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(30),
}), 'query'), async (req, res) => {
  const q = req.query as any; const where: string[] = []; const args: any[] = [];
  if (q.role) { where.push('u.role=?'); args.push(q.role); }
  if (q.q) { where.push('(u.full_name LIKE ? OR u.email LIKE ? OR p.name LIKE ?)'); args.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
  const [items] = await pool.query(`SELECT u.id,u.role,u.full_name,u.email,u.phone,u.created_at,p.name AS provider_name,p.wilaya
    FROM users u LEFT JOIN providers p ON p.user_id=u.id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY u.id DESC LIMIT ? OFFSET ?`, [...args, q.limit, (q.page - 1) * q.limit]);
  res.json({ items, page: q.page, limit: q.limit });
});

// حذف حساب مع كل ما يرتبط به (مواعيد، طلبات، وثائق، تقييمات...)
admin.delete('/admin/users/:id', ...guard, validate(idParam, 'params'), async (req, res) => {
  const id = Number(req.params.id);
  if (id === (req as AuthedRequest).user.id) throw new HttpError(403, 'cannot_delete_self');
  const [u]: any = await pool.query('SELECT role FROM users WHERE id=?', [id]);
  if (!u[0]) throw new HttpError(404, 'not_found');
  if (u[0].role === 'admin') throw new HttpError(403, 'cannot_delete_admin');
  const [docs]: any = await pool.query('SELECT file_key FROM documents WHERE patient_id=?', [id]);
  const [prov]: any = await pool.query('SELECT id FROM providers WHERE user_id=?', [id]);
  const pid = prov[0]?.id ?? 0;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM reviews WHERE patient_id=? OR provider_id=?', [id, pid]);
    await conn.query('DELETE FROM request_targets WHERE provider_id=? OR request_id IN (SELECT id FROM requests WHERE patient_id=?)', [pid, id]);
    await conn.query("UPDATE requests SET accepted_provider_id=NULL, status='closed' WHERE accepted_provider_id=?", [pid]);
    await conn.query('DELETE FROM requests WHERE patient_id=?', [id]);
    await conn.query('DELETE FROM notifications WHERE user_id=?', [id]);
    await conn.query('DELETE FROM appointments WHERE patient_id=? OR provider_id=?', [id, pid]);
    await conn.query('DELETE FROM documents WHERE patient_id=?', [id]);
    await conn.query('DELETE FROM providers WHERE user_id=?', [id]);
    await conn.query('DELETE FROM users WHERE id=?', [id]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  for (const d of docs) await storage.remove(d.file_key).catch(() => undefined);
  res.json({ ok: true });
});

// إعادة تهيئة كاملة (تبقى حسابات الإدارة والتخصصات). معطلة ما لم يُفعَّل ALLOW_ADMIN_RESET=true
admin.post('/admin/reset', ...guard, validate(z.object({ confirm: z.literal('RESET') })), async (_req, res) => {
  if (!env.ALLOW_ADMIN_RESET) throw new HttpError(403, 'reset_disabled');
  const [docs]: any = await pool.query('SELECT file_key FROM documents');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const t of ['reviews', 'request_targets', 'requests', 'notifications', 'appointments', 'medication_logs', 'medications', 'patient_conditions', 'shares', 'documents', 'providers'])
      await conn.query(`DELETE FROM ${t}`);
    await conn.query("DELETE FROM users WHERE role<>'admin'");
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  for (const d of docs) await storage.remove(d.file_key).catch(() => undefined);
  res.json({ ok: true });
});
