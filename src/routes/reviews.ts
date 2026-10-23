import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
import { notify } from '../notify.js';
export const reviews = Router();
const idParam = z.object({ id: z.coerce.number().int().positive() });

const recompute = (pid: number) => pool.query(
  `UPDATE providers SET rating_avg=(SELECT COALESCE(ROUND(AVG(rating),2),0) FROM reviews WHERE provider_id=?),
     rating_count=(SELECT COUNT(*) FROM reviews WHERE provider_id=?) WHERE id=?`, [pid, pid, pid]);

// التقييم لمن تعامل فعلاً: موعد منتهٍ أو طلب قُبل لدى هذا المقدّم
reviews.post('/providers/:id/reviews', requireAuth, requireRole('patient'), validate(idParam, 'params'),
  validate(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(500).optional() })), async (req, res) => {
    const { id: uid } = (req as AuthedRequest).user; const pid = Number(req.params.id);
    const [p]: any = await pool.query('SELECT id,user_id FROM providers WHERE id=?', [pid]);
    if (!p[0]) throw new HttpError(404, 'provider_not_found');
    const [a]: any = await pool.query("SELECT id FROM appointments WHERE patient_id=? AND provider_id=? AND status='done' LIMIT 1", [uid, pid]);
    const [r]: any = a.length ? [[1]] : await pool.query('SELECT id FROM requests WHERE patient_id=? AND accepted_provider_id=? LIMIT 1', [uid, pid]);
    if (!r.length) throw new HttpError(403, 'not_eligible');
    await pool.query('INSERT INTO reviews (provider_id,patient_id,rating,comment) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE rating=VALUES(rating),comment=VALUES(comment)',
      [pid, uid, req.body.rating, req.body.comment ?? null]);
    await recompute(pid);
    await notify(p[0].user_id, 'review_new', 'تقييم جديد', `${req.body.rating}/5`, pid);
    res.status(201).json({ ok: true });
  });

reviews.get('/providers/:id/reviews', validate(idParam, 'params'),
  validate(z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }), 'query'), async (req, res) => {
    const q = req.query as any;
    const [items] = await pool.query(`SELECT r.id,r.rating,r.comment,r.created_at,SUBSTRING_INDEX(u.full_name,' ',1) AS patient_first_name
      FROM reviews r JOIN users u ON u.id=r.patient_id WHERE r.provider_id=? ORDER BY r.id DESC LIMIT ? OFFSET ?`, [req.params.id, q.limit, (q.page - 1) * q.limit]);
    res.json({ items, page: q.page, limit: q.limit });
  });

reviews.delete('/providers/:id/reviews/mine', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const [r]: any = await pool.query('DELETE FROM reviews WHERE provider_id=? AND patient_id=?', [req.params.id, (req as AuthedRequest).user.id]);
  if (!r.affectedRows) throw new HttpError(404, 'not_found');
  await recompute(Number(req.params.id));
  res.json({ ok: true });
});
