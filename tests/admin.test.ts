import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';
import { storage } from '../src/storage/index.js';

const s = Date.now(); const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const A = (t: string) => ({ Authorization: `Bearer ${t}` });
let adm = '', pat = '', pharm = '', patId = 0, pharmUserId = 0, docId = 0;

beforeAll(async () => {
  await pool.query("INSERT INTO users (role,full_name,email,password_hash) VALUES ('admin','Adm',?,?)", [`t+adm${s}@test.dz`, await bcrypt.hash(pw, 4)]);
  adm = (await request(app).post('/api/auth/login').send({ email: `t+adm${s}@test.dz`, password: pw })).body.token;
  pat = await reg({ fullName: 'Victim Patient', email: `t+ap${s}@test.dz` });
  pharm = await reg({ fullName: 'Victim Pharm', email: `t+aph${s}@test.dz`, role: 'pharmacy', provider: { name: 'Ph Victim', wilaya: 'Guelma', lat: 10.001, lng: 10.001 } });
  patId = (await request(app).get('/api/me').set(A(pat))).body.id;
  pharmUserId = (await request(app).get('/api/me').set(A(pharm))).body.id;
  docId = (await request(app).post('/api/documents').set(A(pat)).field('title', 'x').field('kind', 'prescription')
    .attach('file', Buffer.from('%PDF-1.4 adm'), { filename: 'a.pdf', contentType: 'application/pdf' })).body.id;
});
afterAll(async () => {
  const [keys]: any = await pool.query("SELECT file_key FROM documents WHERE patient_id IN (SELECT id FROM users WHERE email LIKE 't+%@test.dz')");
  for (const k of keys) await storage.remove(k.file_key).catch(() => {});
  await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 't+%@test.dz')");
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz' AND role='admin'");
  await pool.end();
});

describe('admin', () => {
  it('is closed to non-admins and cannot be self-registered', async () => {
    expect((await request(app).get('/api/admin/stats').set(A(pat))).status).toBe(403);
    expect((await request(app).get('/api/admin/stats')).status).toBe(401);
    expect((await request(app).post('/api/auth/register').send({ fullName: 'Hack', email: `t+hk${s}@test.dz`, password: pw, role: 'admin' })).status).toBe(400);
  });
  it('shows stats and a searchable user list without password hashes', async () => {
    const st = await request(app).get('/api/admin/stats').set(A(adm));
    expect(st.status).toBe(200); expect(Number(st.body.patients)).toBeGreaterThanOrEqual(1);
    const l = await request(app).get('/api/admin/users').set(A(adm)).query({ q: `t+ap${s}` });
    expect(l.body.items.length).toBe(1); expect(l.body.items[0].password_hash).toBeUndefined();
  });
  it('deletes a pharmacy that already received a request (cascade)', async () => {
    const r = await request(app).post('/api/requests').set(A(pat)).send({ kind: 'prescription', documentId: docId, lat: 10.001, lng: 10.001, radiusKm: 5 });
    expect(r.status).toBe(201);
    expect((await request(app).delete(`/api/admin/users/${pharmUserId}`).set(A(adm))).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: `t+aph${s}@test.dz`, password: pw })).status).toBe(401);
  });
  it('deletes a patient with documents and requests, and files go away', async () => {
    expect((await request(app).delete(`/api/admin/users/${patId}`).set(A(adm))).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: `t+ap${s}@test.dz`, password: pw })).status).toBe(401);
    const [d]: any = await pool.query('SELECT id FROM documents WHERE id=?', [docId]);
    expect(d.length).toBe(0);
  });
  it('protects admins, unknown ids and the reset endpoint', async () => {
    const meId = (await request(app).get('/api/me').set(A(adm))).body.id;
    expect((await request(app).delete(`/api/admin/users/${meId}`).set(A(adm))).status).toBe(403);
    expect((await request(app).delete('/api/admin/users/99999999').set(A(adm))).status).toBe(404);
    expect((await request(app).post('/api/admin/reset').set(A(adm)).send({ confirm: 'nope' })).status).toBe(400);
    expect((await request(app).post('/api/admin/reset').set(A(pat)).send({ confirm: 'RESET' })).status).toBe(401);
  });
});
