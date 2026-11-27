import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
import { notify } from '../notify.js';
import { storage } from '../storage/index.js';
import { parseContent } from '../content.js';
export const requests = Router();

const idParam = z.object({ id: z.coerce.number().int().positive() });
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) };
const typeOf = (kind: string) => (kind === 'prescription' ? 'pharmacy' : 'lab');
const geo = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), radiusKm: z.number().min(1).max(100).default(20) });

async function findNearest(type: string, lat: number, lng: number, radius: number, limit: number, exclude: number[] = []) {
  const dist = '(6371*acos(LEAST(1,cos(radians(?))*cos(radians(p.lat))*cos(radians(p.lng)-radians(?))+sin(radians(?))*sin(radians(p.lat)))))';
  const [rows]: any = await pool.query(
    `SELECT p.id,p.user_id,${dist} AS distance_km FROM providers p
     WHERE p.type=? AND p.is_available_today=1 AND p.lat IS NOT NULL AND p.lng IS NOT NULL ${exclude.length ? 'AND p.id NOT IN (?)' : ''}
     HAVING distance_km<=? ORDER BY distance_km LIMIT ?`,
    [lat, lng, lat, type, ...(exclude.length ? [exclude] : []), radius, limit]);
  if (!rows.length) throw new HttpError(404, 'no_providers_nearby');
  return rows as { id: number; user_id: number; distance_km: number }[];
}
async function addTargets(requestId: number, kind: string, targets: { id: number; user_id: number; distance_km: number }[], priority: string) {
  await pool.query('INSERT INTO request_targets (request_id,provider_id,distance_km) VALUES ?', [targets.map((t) => [requestId, t.id, Math.round(t.distance_km * 100) / 100])]);
  const title = kind === 'prescription' ? 'وصفة جديدة' : 'طلب تحاليل جديد';
  for (const t of targets) await notify(t.user_id, 'request_new', title, priority === 'urgent' ? 'مستعجل' : undefined, requestId);
}

requests.post('/requests', requireAuth, requireRole('patient'), validate(geo.extend({
  kind: z.enum(['prescription', 'lab']), documentId: z.number().int().positive(),
  maxTargets: z.number().int().min(1).max(5).default(3), priority: z.enum(['normal', 'urgent']).default('normal'), note: z.string().max(300).optional(),
})), async (req, res) => {
  const { id: uid } = (req as AuthedRequest).user; const b = req.body;
  const [d]: any = await pool.query('SELECT id FROM documents WHERE id=? AND patient_id=?', [b.documentId, uid]);
  if (!d[0]) throw new HttpError(404, 'document_not_found');
  const targets = await findNearest(typeOf(b.kind), b.lat, b.lng, b.radiusKm, b.maxTargets);
  const [ins]: any = await pool.query('INSERT INTO requests (patient_id,kind,document_id,priority,note) VALUES (?,?,?,?,?)', [uid, b.kind, b.documentId, b.priority, b.note ?? null]);
  await addTargets(ins.insertId, b.kind, targets, b.priority);
  res.status(201).json({ id: ins.insertId, targets: targets.map((t) => ({ providerId: t.id, distanceKm: Math.round(t.distance_km * 100) / 100 })) });
});

requests.get('/requests/mine', requireAuth, requireRole('patient'), validate(z.object(paging), 'query'), async (req, res) => {
  const { id } = (req as AuthedRequest).user; const q = req.query as any;
  const [items] = await pool.query(`SELECT r.id,r.kind,r.priority,r.status,r.created_at,d.title,ap.name AS accepted_provider_name,
      (SELECT COUNT(*) FROM request_targets WHERE request_id=r.id) AS targets,
      (SELECT COUNT(*) FROM request_targets WHERE request_id=r.id AND response<>'pending') AS responded
    FROM requests r JOIN documents d ON d.id=r.document_id LEFT JOIN providers ap ON ap.id=r.accepted_provider_id
    WHERE r.patient_id=? ORDER BY r.id DESC LIMIT ? OFFSET ?`, [id, q.limit, (q.page - 1) * q.limit]);
  res.json({ items, page: q.page, limit: q.limit });
});

// صندوق وارد الصيدلية أو المخبر (يجب أن يسبق مسار /requests/:id)
requests.get('/requests/inbox', requireAuth, requireRole('pharmacy', 'lab'),
  validate(z.object({ response: z.enum(['pending', 'available', 'partial', 'unavailable']).optional(), ...paging }), 'query'), async (req, res) => {
    const { id } = (req as AuthedRequest).user; const q = req.query as any;
    const [items] = await pool.query(`SELECT r.id AS request_id,r.kind,r.priority,r.status,r.created_at,r.note,t.response,
        u.full_name AS patient_name,d.title,t.distance_km,
        (r.status='closed' OR (r.status='accepted' AND r.accepted_provider_id<>p.id)) AS closed_for_me
      FROM request_targets t JOIN providers p ON p.id=t.provider_id JOIN requests r ON r.id=t.request_id
      JOIN users u ON u.id=r.patient_id JOIN documents d ON d.id=r.document_id
      WHERE p.user_id=? ${q.response ? 'AND t.response=?' : ''}
      ORDER BY FIELD(r.priority,'critical','urgent','normal'), r.created_at DESC LIMIT ? OFFSET ?`,
      [id, ...(q.response ? [q.response] : []), q.limit, (q.page - 1) * q.limit]);
    res.json({ items, page: q.page, limit: q.limit });
  });

requests.get('/requests/inbox/:id', requireAuth, requireRole('pharmacy', 'lab'), validate(idParam, 'params'), async (req, res) => {
  const { id: uid } = (req as AuthedRequest).user;
  const [r]: any = await pool.query(`SELECT r.id,r.kind,r.priority,r.status,r.note,r.created_at,t.response,t.note AS my_note,(r.accepted_provider_id=p.id) AS accepted_by_me,u.full_name AS patient_name,
      d.title,d.mime,d.file_key,d.content FROM request_targets t JOIN providers p ON p.id=t.provider_id JOIN requests r ON r.id=t.request_id
      JOIN users u ON u.id=r.patient_id JOIN documents d ON d.id=r.document_id WHERE t.request_id=? AND p.user_id=?`, [req.params.id, uid]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  const { file_key, ...meta } = r[0];
  res.json({ ...meta, content: parseContent(meta.content), url: file_key ? await storage.url(file_key, 300) : null, expiresIn: 300 });
});

requests.get('/requests/:id', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const { id: uid } = (req as AuthedRequest).user;
  const [r]: any = await pool.query('SELECT r.id,r.kind,r.priority,r.status,r.note,r.accepted_provider_id,r.created_at,d.title FROM requests r JOIN documents d ON d.id=r.document_id WHERE r.id=? AND r.patient_id=?', [req.params.id, uid]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  const [targets] = await pool.query(`SELECT p.id AS provider_id,p.name,p.phone,p.address,t.response,t.note,t.distance_km,t.responded_at
    FROM request_targets t JOIN providers p ON p.id=t.provider_id WHERE t.request_id=? ORDER BY t.distance_km`, [r[0].id]);
  res.json({ ...r[0], targets });
});

// رد الصيدلية أو المخبر. أول رد "متوفر كاملاً" يحجز الطلب تلقائياً
requests.post('/requests/:id/respond', requireAuth, requireRole('pharmacy', 'lab'), validate(idParam, 'params'),
  validate(z.object({ response: z.enum(['available', 'partial', 'unavailable']), note: z.string().max(300).optional() })), async (req, res) => {
    const { id: uid } = (req as AuthedRequest).user; const b = req.body;
    const [t]: any = await pool.query(`SELECT t.id,r.patient_id,r.status,r.accepted_provider_id,p.id AS pid,p.name FROM request_targets t
      JOIN requests r ON r.id=t.request_id JOIN providers p ON p.id=t.provider_id WHERE t.request_id=? AND p.user_id=?`, [req.params.id, uid]);
    const x = t[0]; if (!x) throw new HttpError(404, 'not_found');
    if (x.status === 'closed' || (x.status === 'accepted' && x.accepted_provider_id !== x.pid)) throw new HttpError(409, 'request_closed');
    let claimed = false;
    if (b.response === 'available' && x.status === 'open') {
      const [c]: any = await pool.query("UPDATE requests SET status='accepted',accepted_provider_id=? WHERE id=? AND status='open'", [x.pid, req.params.id]);
      if (!c.affectedRows) throw new HttpError(409, 'request_closed');
      claimed = true;
    }
    await pool.query('UPDATE request_targets SET response=?,note=?,responded_at=? WHERE id=?', [b.response, b.note ?? null, new Date(), x.id]);
    await notify(x.patient_id, claimed ? 'request_accepted' : 'request_response', claimed ? 'تم حجز طلبك' : 'ردّ على طلبك', `${x.name}: ${b.response}`, Number(req.params.id));
    res.json({ ok: true, accepted: claimed });
  });

// المريض يختار مقدم خدمة ردّ بـ "متوفر" أو "جزئي"
requests.post('/requests/:id/accept', requireAuth, requireRole('patient'), validate(idParam, 'params'), validate(z.object({ providerId: z.number().int().positive() })), async (req, res) => {
  const { id: uid } = (req as AuthedRequest).user;
  const [r]: any = await pool.query('SELECT status FROM requests WHERE id=? AND patient_id=?', [req.params.id, uid]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  if (r[0].status !== 'open') throw new HttpError(409, 'already_accepted');
  const [t]: any = await pool.query('SELECT t.response,p.user_id FROM request_targets t JOIN providers p ON p.id=t.provider_id WHERE t.request_id=? AND t.provider_id=?', [req.params.id, req.body.providerId]);
  if (!t[0]) throw new HttpError(404, 'not_a_target');
  if (!['available', 'partial'].includes(t[0].response)) throw new HttpError(400, 'provider_not_available');
  const [c]: any = await pool.query("UPDATE requests SET status='accepted',accepted_provider_id=? WHERE id=? AND status='open'", [req.body.providerId, req.params.id]);
  if (!c.affectedRows) throw new HttpError(409, 'already_accepted');
  await notify(t[0].user_id, 'request_chosen', 'اختارك المريض', undefined, Number(req.params.id));
  res.json({ ok: true });
});

// توسيع البحث إلى مقدمي خدمة أبعد (إحداثيات المريض تُرسل مع الطلب ولا تُخزَّن)
requests.post('/requests/:id/expand', requireAuth, requireRole('patient'), validate(idParam, 'params'),
  validate(geo.extend({ extra: z.number().int().min(1).max(5).default(3) })), async (req, res) => {
    const { id: uid } = (req as AuthedRequest).user; const b = req.body;
    const [r]: any = await pool.query('SELECT kind,priority,status FROM requests WHERE id=? AND patient_id=?', [req.params.id, uid]);
    if (!r[0]) throw new HttpError(404, 'not_found');
    if (r[0].status !== 'open') throw new HttpError(409, 'not_open');
    const [ex]: any = await pool.query('SELECT provider_id FROM request_targets WHERE request_id=?', [req.params.id]);
    const targets = await findNearest(typeOf(r[0].kind), b.lat, b.lng, b.radiusKm, b.extra, ex.map((e: any) => e.provider_id));
    await addTargets(Number(req.params.id), r[0].kind, targets, r[0].priority);
    res.json({ added: targets.length });
  });

requests.post('/requests/:id/close', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const { id: uid } = (req as AuthedRequest).user;
  const [r]: any = await pool.query('SELECT status FROM requests WHERE id=? AND patient_id=?', [req.params.id, uid]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  if (r[0].status === 'closed') throw new HttpError(409, 'already_closed');
  await pool.query("UPDATE requests SET status='closed' WHERE id=?", [req.params.id]);
  res.json({ ok: true });
});
