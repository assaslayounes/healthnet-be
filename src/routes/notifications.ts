import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';
import { validate } from '../middleware.js';
export const notifications = Router();
const page = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) });
notifications.get('/notifications', requireAuth, validate(page, 'query'), async (req, res) => {
  const { id } = (req as AuthedRequest).user; const q = req.query as any;
  const [items] = await pool.query('SELECT id,type,title,body,ref_id,is_read,created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT ? OFFSET ?', [id, q.limit, (q.page - 1) * q.limit]);
  const [u]: any = await pool.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND is_read=0', [id]);
  res.json({ items, unread: u[0].n, page: q.page, limit: q.limit });
});
notifications.post('/notifications/read', requireAuth, validate(z.object({ ids: z.array(z.number().int()).max(100).optional() })), async (req, res) => {
  const { id } = (req as AuthedRequest).user; const ids: number[] | undefined = req.body.ids;
  if (ids?.length) await pool.query('UPDATE notifications SET is_read=1 WHERE user_id=? AND id IN (?)', [id, ids]);
  else await pool.query('UPDATE notifications SET is_read=1 WHERE user_id=?', [id]);
  res.json({ ok: true });
});
