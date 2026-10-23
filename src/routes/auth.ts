import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db.js';
import { sign, requireAuth, PROVIDER_ROLES, type AuthedRequest } from '../auth.js';
import { HttpError, validate, authLimiter } from '../middleware.js';
export const auth = Router();

const providerInfo = z.object({
  name: z.string().min(2).max(140), specialtySlug: z.string().max(60).optional(),
  wilaya: z.string().min(2).max(60), city: z.string().max(80).optional(), address: z.string().max(255).optional(),
  lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(),
});
const registerSchema = z.object({
  fullName: z.string().min(3).max(120), email: z.string().email().toLowerCase(),
  phone: z.string().min(8).max(30).optional(), password: z.string().min(8).max(100),
  role: z.enum(['patient', 'doctor', 'dentist', 'pharmacy', 'lab']).default('patient'),
  provider: providerInfo.optional(),
}).superRefine((d, ctx) => {
  if (d.role !== 'patient' && !d.provider) ctx.addIssue({ code: 'custom', path: ['provider'], message: 'required' });
  if (d.role === 'doctor' && !d.provider?.specialtySlug) ctx.addIssue({ code: 'custom', path: ['provider', 'specialtySlug'], message: 'required' });
});

auth.post('/auth/register', authLimiter, validate(registerSchema), async (req, res) => {
  const d = req.body as z.infer<typeof registerSchema>;
  const [ex]: any = await pool.query('SELECT id FROM users WHERE email=?', [d.email]);
  if (ex.length) throw new HttpError(409, 'email_taken');
  let specialtyId: number | null = null;
  if (d.provider?.specialtySlug) {
    const [s]: any = await pool.query('SELECT id FROM specialties WHERE slug=?', [d.provider.specialtySlug]);
    if (!s.length) throw new HttpError(400, 'unknown_specialty');
    specialtyId = s[0].id;
  }
  const hash = await bcrypt.hash(d.password, 10);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [ins]: any = await conn.query('INSERT INTO users (role,full_name,email,phone,password_hash) VALUES (?,?,?,?,?)',
      [d.role, d.fullName, d.email, d.phone ?? null, hash]);
    if (d.provider && PROVIDER_ROLES.includes(d.role)) {
      const p = d.provider;
      await conn.query(`INSERT INTO providers (user_id,type,specialty_id,name,wilaya,city,address,lat,lng,phone) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [ins.insertId, d.role, specialtyId, p.name, p.wilaya, p.city ?? null, p.address ?? null, p.lat ?? null, p.lng ?? null, d.phone ?? null]);
    }
    await conn.commit();
    res.status(201).json({ token: sign({ id: ins.insertId, role: d.role }), user: { id: ins.insertId, fullName: d.fullName, role: d.role } });
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
});

auth.post('/auth/login', authLimiter, validate(z.object({ email: z.string().email().toLowerCase(), password: z.string().min(1) })), async (req, res) => {
  const [rows]: any = await pool.query('SELECT * FROM users WHERE email=?', [req.body.email]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(req.body.password, u.password_hash))) throw new HttpError(401, 'bad_credentials');
  res.json({ token: sign({ id: u.id, role: u.role }), user: { id: u.id, fullName: u.full_name, role: u.role } });
});

auth.get('/me', requireAuth, async (req, res) => {
  const { id } = (req as AuthedRequest).user;
  const [rows]: any = await pool.query('SELECT id,role,full_name,email,phone,lang FROM users WHERE id=?', [id]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  const [prov]: any = await pool.query('SELECT * FROM providers WHERE user_id=?', [id]);
  res.json({ ...rows[0], provider: prov[0] ?? null });
});

auth.patch('/me', requireAuth, validate(z.object({
  fullName: z.string().min(3).max(120).optional(), phone: z.string().min(8).max(30).optional(), lang: z.enum(['ar', 'en']).optional(),
}).refine((o) => Object.keys(o).length > 0)), async (req, res) => {
  const { id } = (req as AuthedRequest).user; const b = req.body;
  await pool.query('UPDATE users SET full_name=COALESCE(?,full_name), phone=COALESCE(?,phone), lang=COALESCE(?,lang) WHERE id=?',
    [b.fullName ?? null, b.phone ?? null, b.lang ?? null, id]);
  res.json({ ok: true });
});

auth.post('/me/password', requireAuth, validate(z.object({ current: z.string(), next: z.string().min(8).max(100) })), async (req, res) => {
  const { id } = (req as AuthedRequest).user;
  const [rows]: any = await pool.query('SELECT password_hash FROM users WHERE id=?', [id]);
  if (!(await bcrypt.compare(req.body.current, rows[0].password_hash))) throw new HttpError(400, 'wrong_password');
  await pool.query('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(req.body.next, 10), id]);
  res.json({ ok: true });
});
