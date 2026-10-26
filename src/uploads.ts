import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { HttpError } from './middleware.js';
import { storage } from './storage/index.js';

export const TYPES: Record<string, { ext: string; magic: number[] }> = {
  'application/pdf': { ext: 'pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  'image/jpeg': { ext: 'jpg', magic: [0xff, 0xd8] },
  'image/png': { ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47] },
};
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_r, f, cb) => (TYPES[f.mimetype] ? cb(null, true) : cb(new HttpError(400, 'unsupported_file_type') as any)) });

/** يتحقق من محتوى الملف الفعلي ثم يحفظه في مجلد المريض صاحب الملف الطبي */
export async function storeUpload(f: Express.Multer.File | undefined, patientId: number) {
  if (!f) throw new HttpError(400, 'file_required');
  const t = TYPES[f.mimetype];
  if (!t.magic.every((b, i) => f.buffer[i] === b)) throw new HttpError(400, 'file_content_mismatch');
  const key = `docs/${patientId}/${randomUUID()}.${t.ext}`;
  await storage.put(key, f.buffer, f.mimetype);
  return { key, mime: f.mimetype, size: f.size };
}
