import { pool } from './db.js';
export const notify = (userId: number, type: string, title: string, body?: string, refId?: number) =>
  pool.query('INSERT INTO notifications (user_id,type,title,body,ref_id) VALUES (?,?,?,?,?)', [userId, type, title, body ?? null, refId ?? null]);
