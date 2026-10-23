import { createHmac } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../env.js';

export interface Storage {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  url(key: string, ttlSeconds?: number): Promise<string>;
  remove(key: string): Promise<void>;
}
export const safeKey = (k: string) => /^[a-zA-Z0-9/_.-]+$/.test(k) && !k.includes('..');
export const signLocal = (key: string, exp: number) =>
  createHmac('sha256', env.JWT_SECRET).update(`${key}.${exp}`).digest('hex');

class LocalStorage implements Storage {
  private p = (k: string) => path.resolve(env.UPLOAD_DIR, k);
  async put(key: string, data: Buffer) { await fs.mkdir(path.dirname(this.p(key)), { recursive: true }); await fs.writeFile(this.p(key), data); }
  async url(key: string, ttl = 300) {
    const exp = Math.floor(Date.now() / 1000) + ttl;
    return `/api/files/${key}?exp=${exp}&sig=${signLocal(key, exp)}`;
  }
  async remove(key: string) { await fs.rm(this.p(key), { force: true }); }
  absolute(key: string) { return this.p(key); }
}
class S3Storage implements Storage {
  private c = new S3Client({ region: env.S3_REGION, endpoint: env.S3_ENDPOINT, forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY!, secretAccessKey: env.S3_SECRET_KEY! } });
  async put(key: string, data: Buffer, mime: string) { await this.c.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: data, ContentType: mime })); }
  url(key: string, ttl = 300) { return getSignedUrl(this.c, new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }), { expiresIn: ttl }); }
  async remove(key: string) { await this.c.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key })); }
}
export const storage: Storage & { absolute?: (k: string) => string } =
  env.STORAGE_DRIVER === 's3' ? new S3Storage() : new LocalStorage();
