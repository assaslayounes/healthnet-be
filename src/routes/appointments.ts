import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
import { notify } from '../notify.js';
import { randomBytes } from 'node:crypto';
import { refreshQueue } from '../queue.js';
export const appointments = Router();
const idParam = z.object({ id: z.coerce.number().int().positive() });
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) };
const status = z.enum(['pending', 'confirmed', 'done', 'cancelled']);
const priority = z.enum(['normal', 'urgent', 'critical']);
const myProvider = async (userId: number) => {
  const [r]: any = await pool.query('SELECT id FROM providers WHERE user_id=?', [userId]);
  if (!r[0]) throw new HttpError(404, 'provider_not_found');
  return r[0].id as number;
};

appointments.post('/appointments', requireAuth, requireRole('patient'),
  validate(z.object({ providerId: z.number().int().positive(), scheduledAt: z.string().datetime(), note: z.string().max(300).optional() })),
  async (req, res) => {
    const { id: patientId } = (req as AuthedRequest).user; const b = req.body; const when = new Date(b.scheduledAt);
    if (when.getTime() < Date.now() + 60_000) throw new HttpError(400, 'past_time');
    const [p]: any = await pool.query('SELECT id,user_id,type FROM providers WHERE id=?', [b.providerId]);
    if (!p[0]) throw new HttpError(404, 'provider_not_found');
    if (p[0].type === 'pharmacy') throw new HttpError(400, 'not_bookable');
    const [c]: any = await pool.query("SELECT id FROM appointments WHERE provider_id=? AND scheduled_at=? AND status IN ('pending','confirmed')", [b.providerId, when]);
    if (c.length) throw new HttpError(409, 'slot_taken');
    let ins: any;
    try { [ins] = await pool.query('INSERT INTO appointments (patient_id,provider_id,scheduled_at,note,checkin_code) VALUES (?,?,?,?,?)', [patientId, b.providerId, when, b.note ?? null, randomBytes(6).toString('hex')]); }
    catch (e: any) { if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'slot_taken'); throw e; }
    const [u]: any = await pool.query('SELECT full_name FROM users WHERE id=?', [patientId]);
    await notify(p[0].user_id, 'appointment_new', 'موعد جديد', u[0].full_name, ins.insertId);
    res.status(201).json({ id: ins.insertId });
  });

appointments.get('/appointments/mine', requireAuth, requireRole('patient'), validate(z.object({ status: status.optional(), ...paging }), 'query'), async (req, res) => {
  const { id } = (req as AuthedRequest).user; const q = req.query as any;
  const [items] = await pool.query(`SELECT a.id,a.scheduled_at,a.priority,a.status,a.note,a.checkin_code,IF(a.status='confirmed',(SELECT COUNT(*) FROM appointments b WHERE b.provider_id=a.provider_id AND b.status='confirmed'
        AND DATE(b.scheduled_at)=DATE(a.scheduled_at) AND b.id<>a.id AND (FIELD(b.priority,'critical','urgent','normal')<FIELD(a.priority,'critical','urgent','normal')
        OR (b.priority=a.priority AND (b.scheduled_at<a.scheduled_at OR (b.scheduled_at=a.scheduled_at AND b.id<a.id))))),NULL) AS ahead,p.id AS provider_id,p.name AS provider_name,p.type,p.phone,s.name_ar,s.name_en
    FROM appointments a JOIN providers p ON p.id=a.provider_id LEFT JOIN specialties s ON s.id=p.specialty_id
    WHERE a.patient_id=? ${q.status ? 'AND a.status=?' : ''} ORDER BY a.scheduled_at DESC LIMIT ? OFFSET ?`,
    [id, ...(q.status ? [q.status] : []), q.limit, (q.page - 1) * q.limit]);
  res.json({ items, page: q.page, limit: q.limit });
});

appointments.get('/appointments/incoming', requireAuth, requireRole('doctor', 'dentist', 'lab'),
  validate(z.object({ status: status.optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional(), ...paging }), 'query'), async (req, res) => {
    const pid = await myProvider((req as AuthedRequest).user.id); const q = req.query as any;
    const where = ['a.provider_id=?']; const args: any[] = [pid];
    if (q.status) { where.push('a.status=?'); args.push(q.status); }
    if (q.from) { where.push('a.scheduled_at>=?'); args.push(new Date(q.from)); }
    if (q.to) { where.push('a.scheduled_at<=?'); args.push(new Date(q.to)); }
    const [items] = await pool.query(`SELECT a.id,a.scheduled_at,a.priority,a.status,a.note,u.id AS patient_id,u.full_name AS patient_name,u.phone AS patient_phone
      FROM appointments a JOIN users u ON u.id=a.patient_id WHERE ${where.join(' AND ')}
      ORDER BY FIELD(a.priority,'critical','urgent','normal'), a.scheduled_at LIMIT ? OFFSET ?`, [...args, q.limit, (q.page - 1) * q.limit]);
    res.json({ items, page: q.page, limit: q.limit });
  });

// الطبيب يحدّث الحالة ودرجة الأولوية
appointments.patch('/appointments/:id', requireAuth, requireRole('doctor', 'dentist', 'lab'), validate(idParam, 'params'),
  validate(z.object({ status: status.optional(), priority: priority.optional() }).refine((o) => o.status || o.priority)), async (req, res) => {
    const pid = await myProvider((req as AuthedRequest).user.id); const b = req.body;
    const [a]: any = await pool.query('SELECT id,patient_id,status,scheduled_at FROM appointments WHERE id=? AND provider_id=?', [req.params.id, pid]);
    if (!a[0]) throw new HttpError(404, 'not_found');
    if (['done', 'cancelled'].includes(a[0].status)) throw new HttpError(409, 'closed');
    await pool.query('UPDATE appointments SET status=COALESCE(?,status), priority=COALESCE(?,priority) WHERE id=?', [b.status ?? null, b.priority ?? null, a[0].id]);
    if (b.status) await notify(a[0].patient_id, 'appointment_status', 'تحديث على موعدك', b.status, a[0].id);
    await refreshQueue(pid, a[0].scheduled_at);
    res.json({ ok: true });
  });

appointments.post('/appointments/:id/cancel', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const { id: uid } = (req as AuthedRequest).user;
  const [a]: any = await pool.query('SELECT a.id,a.status,a.scheduled_at,a.provider_id,p.user_id AS provider_user FROM appointments a JOIN providers p ON p.id=a.provider_id WHERE a.id=? AND a.patient_id=?', [req.params.id, uid]);
  if (!a[0]) throw new HttpError(404, 'not_found');
  if (!['pending', 'confirmed'].includes(a[0].status)) throw new HttpError(409, 'closed');
  await pool.query("UPDATE appointments SET status='cancelled' WHERE id=?", [a[0].id]);
  await notify(a[0].provider_user, 'appointment_cancelled', 'أُلغي موعد', undefined, a[0].id);
  await refreshQueue(a[0].provider_id, a[0].scheduled_at);
  res.json({ ok: true });
});

// رمز الحضور (QR): المريض يعرضه، ومقدم الخدمة يفتحه أو يدخله فيُسجَّل الحضور ويدخل الطابور
const codeParam = z.object({ code: z.string().regex(/^[a-f0-9]{12}$/) });
const checkinRoles = requireRole('doctor', 'dentist', 'lab');
appointments.get('/appointments/checkin/:code', requireAuth, checkinRoles, validate(codeParam, 'params'), async (req, res) => {
  const pid = await myProvider((req as AuthedRequest).user.id);
  const [a]: any = await pool.query(`SELECT a.id,a.scheduled_at,a.status,a.priority,u.full_name AS patient_name FROM appointments a
    JOIN users u ON u.id=a.patient_id WHERE a.checkin_code=? AND a.provider_id=?`, [req.params.code, pid]);
  if (!a[0]) throw new HttpError(404, 'not_found');
  res.json(a[0]);
});
appointments.post('/appointments/checkin/:code', requireAuth, checkinRoles, validate(codeParam, 'params'), async (req, res) => {
  const pid = await myProvider((req as AuthedRequest).user.id);
  const [a]: any = await pool.query(`SELECT a.id,a.patient_id,a.status,a.scheduled_at,u.full_name AS patient_name FROM appointments a
    JOIN users u ON u.id=a.patient_id WHERE a.checkin_code=? AND a.provider_id=?`, [req.params.code, pid]);
  if (!a[0]) throw new HttpError(404, 'not_found');
  if (!['pending', 'confirmed'].includes(a[0].status)) throw new HttpError(409, 'closed');
  await pool.query("UPDATE appointments SET status='confirmed', arrived_at=COALESCE(arrived_at,?) WHERE id=?", [new Date(), a[0].id]);
  await notify(a[0].patient_id, 'checked_in', 'تم تسجيل حضورك', undefined, a[0].id);
  await refreshQueue(pid, a[0].scheduled_at);
  res.json({ ok: true, patientName: a[0].patient_name });
});
