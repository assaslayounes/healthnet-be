import 'dotenv/config';
import { z } from 'zod';
const s = z.object({
  PORT: z.coerce.number().default(4000),
  JWT_SECRET: z.string().min(8),
  CORS_ORIGIN: z.string().default('*'),
  ALLOW_ADMIN_RESET: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().default('uploads'),
  S3_ENDPOINT: z.string().optional(), S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().optional(), S3_ACCESS_KEY: z.string().optional(), S3_SECRET_KEY: z.string().optional(),
});
export const env = s.parse(process.env);
