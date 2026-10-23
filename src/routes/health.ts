import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
export const health = Router();
const patient = [requireAuth, requireRole('patient')];
const uid = (req: unknown) => (req as AuthedRequest).user.id;
const CONDITIONS = ['diabetes', 'hypertension', 'asthma', 'heart_disease', 'kidney_disease', 'thyroid', 'epilepsy', 'arthritis', 'other'] as const;
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const idParam = z.object({ id: z.coerce.number().int().positive() });
const parseTimes = (v: unknown): string[] => (typeof v === 'string' ? JSON.parse(v) : (v as string[]));

health.get('/health/conditions', ...patient, async (req, res) => {
  const [r]: any = await pool.query('SELECT code FROM patient_conditions WHERE patient_id=? ORDER BY code', [uid(req)]);
  res.json({ conditions: r.map((x: any) => x.code) });
});
health.put('/health/conditions', ...patient, validate(z.object({ conditions: z.array(z.enum(CONDITIONS)).max(10) })), async (req, res) => {
  const list = [...new Set(req.body.conditions as string[])];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM patient_conditions WHERE patient_id=?', [uid(req)]);
    if (list.length) await conn.query('INSERT INTO patient_conditions (patient_id,code) VALUES ?', [list.map((c) => [uid(req), c])]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  res.json({ conditions: list });
});

const medBody = z.object({
  name: z.string().min(2).max(120), dose: z.string().max(60).optional(), times: z.array(hhmm).min(1).max(6),
  startDate: day.optional(), endDate: day.nullable().optional(), note: z.string().max(300).optional(),
});
const medCols = 'id,name,dose,times,note,is_active,DATE_FORMAT(start_date,\'%Y-%m-%d\') AS start_date,DATE_FORMAT(end_date,\'%Y-%m-%d\') AS end_date';
const owned = async (id: number, patientId: number) => {
  const [r]: any = await pool.query('SELECT * FROM medications WHERE id=? AND patient_id=?', [id, patientId]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  return r[0];
};

health.post('/medications', ...patient, validate(medBody), async (req, res) => {
  const b = req.body; const times = [...new Set(b.times as string[])].sort();
  const [ins]: any = await pool.query('INSERT INTO medications (patient_id,name,dose,times,start_date,end_date,note) VALUES (?,?,?,?,COALESCE(?,CURDATE()),?,?)',
    [uid(req), b.name, b.dose ?? null, JSON.stringify(times), b.startDate ?? null, b.endDate ?? null, b.note ?? null]);
  res.status(201).json({ id: ins.insertId });
});
health.get('/medications', ...patient, async (req, res) => {
  const [r]: any = await pool.query(`SELECT ${medCols} FROM medications WHERE patient_id=? AND is_active=1 ORDER BY id DESC`, [uid(req)]);
  res.json({ items: r.map((m: any) => ({ ...m, times: parseTimes(m.times) })) });
});
// يجب أن يسبق /medications/:id
health.get('/medications/schedule', ...patient, validate(z.object({ date: day }), 'query'), async (req, res) => {
  const date = (req.query as any).date as string;
  const [meds]: any = await pool.query(`SELECT id,name,dose,times FROM medications WHERE patient_id=? AND is_active=1 AND start_date<=? AND (end_date IS NULL OR end_date>=?)`, [uid(req), date, date]);
  const taken = new Set<string>();
  if (meds.length) {
    const [logs]: any = await pool.query('SELECT medication_id,dose_time FROM medication_logs WHERE log_date=? AND medication_id IN (?)', [date, meds.map((m: any) => m.id)]);
    for (const l of logs) taken.add(`${l.medication_id}-${l.dose_time}`);
  }
  const items = meds.flatMap((m: any) => parseTimes(m.times).map((t) => ({ medicationId: m.id, name: m.name, dose: m.dose, time: t, taken: taken.has(`${m.id}-${t}`) })));
  items.sort((a: any, b: any) => a.time.localeCompare(b.time));
  res.json({ date, items });
});
health.patch('/medications/:id', ...patient, validate(idParam, 'params'), validate(medBody.partial().extend({ isActive: z.boolean().optional() }).refine((o) => Object.keys(o).length > 0)), async (req, res) => {
  await owned(Number(req.params.id), uid(req)); const b = req.body;
  const map: Record<string, string> = { name: 'name', dose: 'dose', times: 'times', startDate: 'start_date', endDate: 'end_date', note: 'note', isActive: 'is_active' };
  const keys = Object.keys(b);
  const vals = keys.map((k) => (k === 'times' ? JSON.stringify([...new Set(b.times as string[])].sort()) : typeof b[k] === 'boolean' ? Number(b[k]) : b[k]));
  await pool.query(`UPDATE medications SET ${keys.map((k) => `${map[k]}=?`).join(',')} WHERE id=?`, [...vals, req.params.id]);
  res.json({ ok: true });
});
health.delete('/medications/:id', ...patient, validate(idParam, 'params'), async (req, res) => {
  await owned(Number(req.params.id), uid(req));
  await pool.query('DELETE FROM medications WHERE id=?', [req.params.id]);
  res.json({ ok: true });
});
const doseBody = z.object({ date: day, time: hhmm });
health.post('/medications/:id/taken', ...patient, validate(idParam, 'params'), validate(doseBody), async (req, res) => {
  const m = await owned(Number(req.params.id), uid(req));
  if (!parseTimes(m.times).includes(req.body.time)) throw new HttpError(400, 'invalid_time');
  await pool.query('INSERT IGNORE INTO medication_logs (medication_id,log_date,dose_time) VALUES (?,?,?)', [m.id, req.body.date, req.body.time]);
  res.json({ ok: true });
});
health.delete('/medications/:id/taken', ...patient, validate(idParam, 'params'), validate(doseBody, 'query'), async (req, res) => {
  const m = await owned(Number(req.params.id), uid(req)); const q = req.query as any;
  await pool.query('DELETE FROM medication_logs WHERE medication_id=? AND log_date=? AND dose_time=?', [m.id, q.date, q.time]);
  res.json({ ok: true });
});
