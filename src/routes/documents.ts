import { Router } from 'express';
import multer from 'multer';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole, PROVIDER_ROLES, type AuthedRequest } from '../auth.js';
import { HttpError, validate } from '../middleware.js';
import { storage } from '../storage/index.js';
export const documents = Router();

const TYPES: Record<string, { ext: string; magic: number[] }> = {
  'application/pdf': { ext: 'pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  'image/jpeg': { ext: 'jpg', magic: [0xff, 0xd8] },
  'image/png': { ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47] },
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_r, f, cb) => (TYPES[f.mimetype] ? cb(null, true) : cb(new HttpError(400, 'unsupported_file_type') as any)) });
const idParam = z.object({ id: z.coerce.number().int().positive() });
const tokenParam = z.object({ token: z.string().length(32).regex(/^[a-f0-9]+$/) });
const owned = async (docId: number, uid: number) => {
  const [r]: any = await pool.query('SELECT * FROM documents WHERE id=? AND patient_id=?', [docId, uid]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  return r[0];
};

documents.post('/documents', requireAuth, requireRole('patient'), upload.single('file'),
  validate(z.object({ title: z.string().min(1).max(140), kind: z.enum(['prescription', 'lab_result', 'radiology', 'report', 'other']).default('other') })), async (req, res) => {
    const f = req.file; if (!f) throw new HttpError(400, 'file_required');
    const t = TYPES[f.mimetype];
    if (!t.magic.every((b, i) => f.buffer[i] === b)) throw new HttpError(400, 'file_content_mismatch');
    const { id: uid } = (req as AuthedRequest).user;
    const key = `docs/${uid}/${randomUUID()}.${t.ext}`;
    await storage.put(key, f.buffer, f.mimetype);
    const [ins]: any = await pool.query('INSERT INTO documents (patient_id,title,kind,file_key,mime,size_bytes) VALUES (?,?,?,?,?,?)', [uid, req.body.title, req.body.kind, key, f.mimetype, f.size]);
    res.status(201).json({ id: ins.insertId, title: req.body.title, kind: req.body.kind });
  });

documents.get('/documents', requireAuth, requireRole('patient'), validate(z.object({ kind: z.enum(['prescription', 'lab_result', 'radiology', 'report', 'other']).optional(),
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }), 'query'), async (req, res) => {
  const { id } = (req as AuthedRequest).user; const q = req.query as any;
  const [items] = await pool.query(`SELECT id,title,kind,mime,size_bytes,created_at FROM documents WHERE patient_id=? ${q.kind ? 'AND kind=?' : ''} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [id, ...(q.kind ? [q.kind] : []), q.limit, (q.page - 1) * q.limit]);
  res.json({ items, page: q.page, limit: q.limit });
});

documents.get('/documents/:id/url', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const d = await owned(req.params.id as any, (req as AuthedRequest).user.id);
  res.json({ url: await storage.url(d.file_key, 300), expiresIn: 300 });
});

documents.delete('/documents/:id', requireAuth, requireRole('patient'), validate(idParam, 'params'), async (req, res) => {
  const d = await owned(req.params.id as any, (req as AuthedRequest).user.id);
  try { await pool.query('DELETE FROM documents WHERE id=?', [d.id]); }
  catch (e: any) { if (e.code === 'ER_ROW_IS_REFERENCED_2') throw new HttpError(409, 'document_in_use'); throw e; }
  await storage.remove(d.file_key);
  res.json({ ok: true });
});

// مشاركة وثيقة واحدة برمز مؤقت (يُعرض كـ QR في الواجهة)
documents.post('/documents/:id/shares', requireAuth, requireRole('patient'), validate(idParam, 'params'),
  validate(z.object({ ttlMinutes: z.number().int().min(5).max(1440).default(60) })), async (req, res) => {
    const d = await owned(req.params.id as any, (req as AuthedRequest).user.id);
    const token = randomBytes(16).toString('hex'); const expires = new Date(Date.now() + req.body.ttlMinutes * 60_000);
    await pool.query('INSERT INTO shares (document_id,token,expires_at) VALUES (?,?,?)', [d.id, token, expires]);
    res.status(201).json({ token, expiresAt: expires.toISOString(), path: `/share/${token}` });
  });

documents.get('/shares/:token', requireAuth, requireRole(...PROVIDER_ROLES), validate(tokenParam, 'params'), async (req, res) => {
  const [r]: any = await pool.query(`SELECT d.id,d.title,d.kind,d.mime,d.file_key,u.full_name AS patient_name FROM shares s
    JOIN documents d ON d.id=s.document_id JOIN users u ON u.id=d.patient_id WHERE s.token=? AND s.expires_at>?`, [req.params.token, new Date()]);
  if (!r[0]) throw new HttpError(404, 'invalid_or_expired');
  const { file_key, ...meta } = r[0];
  res.json({ ...meta, url: await storage.url(file_key, 300), expiresIn: 300 });
});

documents.delete('/shares/:token', requireAuth, requireRole('patient'), validate(tokenParam, 'params'), async (req, res) => {
  const [r]: any = await pool.query('DELETE s FROM shares s JOIN documents d ON d.id=s.document_id WHERE s.token=? AND d.patient_id=?', [req.params.token, (req as AuthedRequest).user.id]);
  if (!r.affectedRows) throw new HttpError(404, 'not_found');
  res.json({ ok: true });
});
