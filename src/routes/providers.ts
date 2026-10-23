import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
export const providers = Router();

providers.get('/specialties', async (_q, res) => {
  const [rows] = await pool.query('SELECT id,slug,name_ar,name_en FROM specialties ORDER BY id');
  res.json(rows);
});

const listSchema = z.object({
  type: z.enum(['doctor', 'dentist', 'pharmacy', 'lab']).optional(), specialty: z.string().max(60).optional(),
  wilaya: z.string().max(60).optional(), q: z.string().max(80).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional(),
  availableToday: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20),
});
providers.get('/providers', validate(listSchema, 'query'), async (req, res) => {
  const f = req.query as unknown as z.infer<typeof listSchema>;
  const where: string[] = []; const args: any[] = [];
  const near = f.lat !== undefined && f.lng !== undefined;
  const dist = near ? `(6371*acos(LEAST(1,cos(radians(?))*cos(radians(p.lat))*cos(radians(p.lng)-radians(?))+sin(radians(?))*sin(radians(p.lat)))))` : 'NULL';
  const selArgs = near ? [f.lat, f.lng, f.lat] : [];
  if (f.type) { where.push('p.type=?'); args.push(f.type); }
  if (f.specialty) { where.push('s.slug=?'); args.push(f.specialty); }
  if (f.wilaya) { where.push('p.wilaya=?'); args.push(f.wilaya); }
  if (f.q) { where.push('p.name LIKE ?'); args.push(`%${f.q}%`); }
  if (f.availableToday) { where.push('p.is_available_today=?'); args.push(f.availableToday === 'true' ? 1 : 0); }
  const sql = `SELECT p.id,p.type,p.name,p.wilaya,p.city,p.address,p.lat,p.lng,p.phone,p.is_available_today,
      p.consultation_price,p.rating_avg,p.rating_count,s.slug AS specialty_slug,s.name_ar,s.name_en, ${dist} AS distance_km
    FROM providers p LEFT JOIN specialties s ON s.id=p.specialty_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${near ? 'distance_km IS NULL, distance_km,' : ''} p.rating_avg DESC, p.id LIMIT ? OFFSET ?`;
  const [items] = await pool.query(sql, [...selArgs, ...args, f.limit, (f.page - 1) * f.limit]);
  res.json({ items, page: f.page, limit: f.limit });
});

// أطباء مميزون للصفحة الرئيسية (يجب أن يسبق /providers/:id)
providers.get('/providers/featured', validate(z.object({ limit: z.coerce.number().int().min(1).max(20).default(6) }), 'query'), async (req, res) => {
  const [items] = await pool.query(`SELECT p.id,p.name,p.wilaya,p.city,p.is_available_today,p.consultation_price,p.rating_avg,p.rating_count,
      s.slug AS specialty_slug,s.name_ar,s.name_en FROM providers p LEFT JOIN specialties s ON s.id=p.specialty_id
    WHERE p.type IN ('doctor','dentist') ORDER BY p.rating_avg DESC, p.rating_count DESC, p.id LIMIT ?`, [(req.query as any).limit]);
  res.json({ items });
});

providers.get('/providers/:id', validate(z.object({ id: z.coerce.number().int() }), 'params'), async (req, res) => {
  const [rows]: any = await pool.query(`SELECT p.*,s.slug AS specialty_slug,s.name_ar,s.name_en FROM providers p
    LEFT JOIN specialties s ON s.id=p.specialty_id WHERE p.id=?`, [req.params.id]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  const { user_id, photo_key, ...pub } = rows[0];
  res.json(pub);
});

providers.patch('/providers/me', requireAuth, requireRole('doctor', 'dentist', 'pharmacy', 'lab'), validate(z.object({
  name: z.string().min(2).max(140), address: z.string().max(255), city: z.string().max(80), phone: z.string().max(30),
  bio: z.string().max(1000), consultationPrice: z.number().int().min(0).max(1000000),
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), isAvailableToday: z.boolean(),
}).partial().refine((o) => Object.keys(o).length > 0)), async (req, res) => {
  const b = req.body; const { id } = (req as AuthedRequest).user;
  const map: Record<string, string> = { name: 'name', address: 'address', city: 'city', phone: 'phone', bio: 'bio',
    consultationPrice: 'consultation_price', lat: 'lat', lng: 'lng', isAvailableToday: 'is_available_today' };
  const sets = Object.keys(b).map((k) => `${map[k]}=?`);
  const vals = Object.keys(b).map((k) => (typeof b[k] === 'boolean' ? Number(b[k]) : b[k]));
  const [r]: any = await pool.query(`UPDATE providers SET ${sets.join(',')} WHERE user_id=?`, [...vals, id]);
  if (!r.affectedRows) throw new HttpError(404, 'provider_not_found');
  res.json({ ok: true });
});
