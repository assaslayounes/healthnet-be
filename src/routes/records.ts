import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { pool } from '../db.js';
import { requireAuth, requireRole, PROVIDER_ROLES, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
import { notify } from '../notify.js';
import { storage } from '../storage/index.js';
import { upload, storeUpload } from '../uploads.js';
import { parseContent } from '../content.js';
export const records = Router();
void randomBytes;
const idParam = z.object({ id: z.coerce.number().int().positive() });
const uid = (req: unknown) => (req as AuthedRequest).user.id;

// 1) المخبر الذي حُجز لديه الطلب يرفع النتيجة فتُضاف إلى وثائق المريض
records.post('/requests/:id/result', requireAuth, requireRole('lab'), validate(idParam, 'params'), upload.single('file'),
  validate(z.object({ title: z.string().min(1).max(140).default('نتيجة تحاليل') })), async (req, res) => {
    const [r]: any = await pool.query(`SELECT r.kind,r.patient_id,r.accepted_provider_id,p.id AS pid,p.name FROM requests r
      JOIN request_targets t ON t.request_id=r.id JOIN providers p ON p.id=t.provider_id WHERE r.id=? AND p.user_id=?`, [req.params.id, uid(req)]);
    const x = r[0]; if (!x) throw new HttpError(404, 'not_found');
    if (x.kind !== 'lab') throw new HttpError(400, 'not_a_lab_request');
    if (x.accepted_provider_id !== x.pid) throw new HttpError(403, 'not_accepted_provider');
    const f = await storeUpload(req.file, x.patient_id);
    const [ins]: any = await pool.query("INSERT INTO documents (patient_id,title,kind,file_key,mime,size_bytes,source,uploaded_by) VALUES (?,?,'lab_result',?,?,?,'lab',?)",
      [x.patient_id, req.body.title, f.key, f.mime, f.size, uid(req)]);
    await notify(x.patient_id, 'result_ready', 'نتيجة التحاليل جاهزة', x.name, Number(req.params.id));
    res.status(201).json({ id: ins.insertId });
  });

// 2) الطبيب يضيف تقريراً أو وصفة بعد موعد منتهٍ
records.post('/appointments/:id/report', requireAuth, requireRole('doctor', 'dentist'), validate(idParam, 'params'), upload.single('file'),
  validate(z.object({ title: z.string().min(1).max(140), kind: z.enum(['report', 'prescription']).default('report') })), async (req, res) => {
    const [a]: any = await pool.query('SELECT a.patient_id,a.status,p.name FROM appointments a JOIN providers p ON p.id=a.provider_id WHERE a.id=? AND p.user_id=?', [req.params.id, uid(req)]);
    if (!a[0]) throw new HttpError(404, 'not_found');
    if (a[0].status !== 'done') throw new HttpError(409, 'not_done');
    const f = await storeUpload(req.file, a[0].patient_id);
    const [ins]: any = await pool.query("INSERT INTO documents (patient_id,title,kind,file_key,mime,size_bytes,source,uploaded_by) VALUES (?,?,?,?,?,?,'doctor',?)",
      [a[0].patient_id, req.body.title, req.body.kind, f.key, f.mime, f.size, uid(req)]);
    await notify(a[0].patient_id, 'report_ready', req.body.kind === 'prescription' ? 'وصفة جديدة في ملفك' : 'تقرير جديد في ملفك', a[0].name, Number(req.params.id));
    res.status(201).json({ id: ins.insertId });
  });

// 3) منح صلاحية اطلاع مؤقتة لمقدم خدمة (وثائق محددة أو كل الوثائق) مع إمكانية السحب
records.post('/access-grants', requireAuth, requireRole('patient'), validate(z.object({
  providerId: z.number().int().positive(), documentIds: z.array(z.number().int().positive()).min(1).max(50).optional(), days: z.number().int().min(1).max(30).default(7),
})), async (req, res) => {
  const b = req.body; const patientId = uid(req);
  const [p]: any = await pool.query('SELECT user_id FROM providers WHERE id=?', [b.providerId]);
  if (!p[0]) throw new HttpError(404, 'provider_not_found');
  const ids: number[] = b.documentIds ? [...new Set<number>(b.documentIds)] : [];
  if (ids.length) {
    const [d]: any = await pool.query('SELECT id FROM documents WHERE patient_id=? AND id IN (?)', [patientId, ids]);
    if (d.length !== ids.length) throw new HttpError(404, 'document_not_found');
  }
  const expires = new Date(Date.now() + b.days * 86_400_000);
  const [g]: any = await pool.query('INSERT INTO access_grants (patient_id,provider_id,scope,expires_at) VALUES (?,?,?,?)', [patientId, b.providerId, ids.length ? 'selected' : 'all', expires]);
  if (ids.length) await pool.query('INSERT INTO access_grant_documents (grant_id,document_id) VALUES ?', [ids.map((i) => [g.insertId, i])]);
  const [u]: any = await pool.query('SELECT full_name FROM users WHERE id=?', [patientId]);
  await notify(p[0].user_id, 'access_granted', 'مريض منحك صلاحية الاطلاع', u[0].full_name, g.insertId);
  res.status(201).json({ id: g.insertId, expiresAt: expires.toISOString() });
});
records.get('/access-grants', requireAuth, requireRole('patient'), async (req, res) => {
  const [items] = await pool.query(`SELECT g.id,g.scope,g.expires_at,g.revoked_at,p.name AS provider_name,p.type,
      (g.revoked_at IS NULL AND g.expires_at>?) AS active,(SELECT COUNT(*) FROM access_grant_documents WHERE grant_id=g.id) AS docs
    FROM access_grants g JOIN providers p ON p.id=g.provider_id WHERE g.patient_id=? ORDER BY g.id DESC LIMIT 50`, [new Date(), uid(req)]);
  res.json({ items });
});
records.delete('/access-grants/:id', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const [r]: any = await pool.query('UPDATE access_grants SET revoked_at=? WHERE id=? AND patient_id=? AND revoked_at IS NULL', [new Date(), req.params.id, uid(req)]);
  if (!r.affectedRows) throw new HttpError(404, 'not_found');
  res.json({ ok: true });
});

// جهة مقدم الخدمة: المرضى الذين منحوه صلاحية فعّالة ووثائقهم المسموح بها فقط
const covered = `EXISTS (SELECT 1 FROM access_grants g JOIN providers p ON p.id=g.provider_id
  WHERE g.patient_id=d.patient_id AND p.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?
  AND (g.scope='all' OR EXISTS (SELECT 1 FROM access_grant_documents x WHERE x.grant_id=g.id AND x.document_id=d.id)))`;
const provider = [requireAuth, requireRole(...PROVIDER_ROLES)];
records.get('/access/patients', ...provider, async (req, res) => {
  const [items] = await pool.query(`SELECT u.id AS patient_id,u.full_name AS patient_name,MAX(g.expires_at) AS expires_at
    FROM access_grants g JOIN providers p ON p.id=g.provider_id JOIN users u ON u.id=g.patient_id
    WHERE p.user_id=? AND g.revoked_at IS NULL AND g.expires_at>? GROUP BY u.id,u.full_name ORDER BY MAX(g.expires_at) DESC`, [uid(req), new Date()]);
  res.json({ items });
});
records.get('/access/patients/:id/documents', ...provider, validate(idParam, 'params'), async (req, res) => {
  const [items] = await pool.query(`SELECT d.id,d.title,d.kind,d.source,d.mime,d.created_at,d.content FROM documents d WHERE d.patient_id=? AND ${covered} ORDER BY d.id DESC`,
    [req.params.id, uid(req), new Date()]);
  res.json({ items: (items as any[]).map((d) => ({ ...d, content: parseContent(d.content) })) });
});
records.get('/access/documents/:id/url', ...provider, validate(idParam, 'params'), async (req, res) => {
  const [r]: any = await pool.query(`SELECT d.file_key,d.content FROM documents d WHERE d.id=? AND ${covered}`, [req.params.id, uid(req), new Date()]);
  if (!r[0]) throw new HttpError(404, 'no_access');
  res.json(r[0].file_key ? { url: await storage.url(r[0].file_key, 300), expiresIn: 300 } : { url: null, content: parseContent(r[0].content) });
});

// وصفة إلكترونية أو طلب تحاليل يكتبه الطبيب مباشرة فيصل حساب المريض (بعد تأكيد الموعد أو انتهائه)
const rxItem = z.object({ name: z.string().min(2).max(120), dose: z.string().max(60).optional(), frequency: z.string().max(80).optional(), duration: z.string().max(60).optional() });
records.post('/appointments/:id/prescription', requireAuth, requireRole('doctor', 'dentist'), validate(idParam, 'params'),
  validate(z.object({ kind: z.enum(['prescription', 'lab_order']).default('prescription'), items: z.array(rxItem).min(1).max(20), notes: z.string().max(500).optional() })), async (req, res) => {
    const [a]: any = await pool.query('SELECT a.patient_id,a.status,p.name FROM appointments a JOIN providers p ON p.id=a.provider_id WHERE a.id=? AND p.user_id=?', [req.params.id, uid(req)]);
    if (!a[0]) throw new HttpError(404, 'not_found');
    if (!['confirmed', 'done'].includes(a[0].status)) throw new HttpError(409, 'not_ready');
    const b = req.body; const title = b.kind === 'lab_order' ? 'طلب تحاليل' : 'وصفة طبية';
    const content = { type: b.kind, doctor: a[0].name, items: b.items, notes: b.notes ?? null, issuedAt: new Date().toISOString() };
    const [ins]: any = await pool.query("INSERT INTO documents (patient_id,title,kind,file_key,mime,source,uploaded_by,content) VALUES (?,?,?,NULL,'application/json','doctor',?,?)",
      [a[0].patient_id, `${title} - ${a[0].name}`, b.kind, uid(req), JSON.stringify(content)]);
    await notify(a[0].patient_id, 'report_ready', `${title} جديدة في ملفك`, a[0].name, Number(req.params.id));
    res.status(201).json({ id: ins.insertId });
  });
