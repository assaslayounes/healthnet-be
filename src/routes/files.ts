import { Router } from 'express';
import fs from 'node:fs';
import { storage, safeKey, signLocal } from '../storage/index.js';
import { HttpError } from '../middleware.js';
export const files = Router();
// يعمل فقط مع التخزين المحلي؛ في S3 تُستعمل الروابط الموقعة مباشرة
files.get('/files/*', (req, res) => {
  const key = (req.params as any)[0] as string;
  const exp = Number(req.query.exp); const sig = String(req.query.sig || '');
  if (!storage.absolute || !safeKey(key) || !exp || exp < Date.now() / 1000 || sig !== signLocal(key, exp))
    throw new HttpError(403, 'invalid_link');
  const file = storage.absolute(key);
  if (!fs.existsSync(file)) throw new HttpError(404, 'not_found');
  res.setHeader('Cache-Control', 'private, no-store');
  fs.createReadStream(file).pipe(res);
});
