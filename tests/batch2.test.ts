import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';
import { storage } from '../src/storage/index.js';

const s = Date.now();
const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
let pat = '', pat2 = '', doc = '', pharm = '', providerId = 0, pharmId = 0, apptId = 0, docId = 0, shareToken = '';
const when = new Date(Date.now() + 86_400_000 * 2).toISOString();

beforeAll(async () => {
  pat = await reg({ fullName: 'Pat One', email: `t+b2a${s}@test.dz` });
  pat2 = await reg({ fullName: 'Pat Two', email: `t+b2b${s}@test.dz` });
  doc = await reg({ fullName: 'Doc Test', email: `t+b2d${s}@test.dz`, role: 'doctor', provider: { name: 'Dr Test', wilaya: 'Guelma', specialtySlug: 'general' } });
  pharm = await reg({ fullName: 'Ph Test', email: `t+b2p${s}@test.dz`, role: 'pharmacy', provider: { name: 'Pharm B2', wilaya: 'Guelma' } });
  providerId = (await request(app).get('/api/me').set(auth(doc))).body.provider.id;
  pharmId = (await request(app).get('/api/me').set(auth(pharm))).body.provider.id;
});
afterAll(async () => {
  const sub = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
  const [keys]: any = await pool.query(`SELECT file_key FROM documents WHERE patient_id IN ${sub}`);
  for (const k of keys) await storage.remove(k.file_key).catch(() => {});
  await pool.query(`DELETE FROM notifications WHERE user_id IN ${sub}`);
  await pool.query(`DELETE FROM appointments WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM documents WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM providers WHERE user_id IN ${sub}`);
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});

describe('appointments', () => {
  it('books, then rejects taken slot, past time, pharmacy, and provider booking', async () => {
    const r = await request(app).post('/api/appointments').set(auth(pat)).send({ providerId, scheduledAt: when });
    expect(r.status).toBe(201); apptId = r.body.id;
    expect((await request(app).post('/api/appointments').set(auth(pat2)).send({ providerId, scheduledAt: when })).status).toBe(409);
    expect((await request(app).post('/api/appointments').set(auth(pat)).send({ providerId, scheduledAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
    expect((await request(app).post('/api/appointments').set(auth(pat)).send({ providerId: pharmId, scheduledAt: when })).status).toBe(400);
    expect((await request(app).post('/api/appointments').set(auth(doc)).send({ providerId, scheduledAt: when })).status).toBe(403);
  });
  it('lists for patient and doctor', async () => {
    const m = await request(app).get('/api/appointments/mine').set(auth(pat));
    expect(m.body.items.some((a: any) => a.id === apptId)).toBe(true);
    const i = await request(app).get('/api/appointments/incoming').set(auth(doc));
    expect(i.body.items.some((a: any) => a.id === apptId)).toBe(true);
  });
  it('only the doctor updates status/priority, patient gets notified', async () => {
    expect((await request(app).patch(`/api/appointments/${apptId}`).set(auth(pat)).send({ status: 'confirmed' })).status).toBe(403);
    expect((await request(app).patch(`/api/appointments/${apptId}`).set(auth(doc)).send({ status: 'confirmed', priority: 'urgent' })).status).toBe(200);
    const n = await request(app).get('/api/notifications').set(auth(pat));
    expect(n.body.unread).toBeGreaterThanOrEqual(1);
    await request(app).post('/api/notifications/read').set(auth(pat)).send({});
    expect((await request(app).get('/api/notifications').set(auth(pat))).body.unread).toBe(0);
  });
  it('another patient cannot cancel; owner can', async () => {
    expect((await request(app).post(`/api/appointments/${apptId}/cancel`).set(auth(pat2))).status).toBe(404);
    expect((await request(app).post(`/api/appointments/${apptId}/cancel`).set(auth(pat))).status).toBe(200);
    expect((await request(app).post(`/api/appointments/${apptId}/cancel`).set(auth(pat))).status).toBe(409);
  });
});

describe('documents & shares', () => {
  const pdf = Buffer.from('%PDF-1.4 test');
  it('uploads a pdf, rejects wrong type and spoofed content', async () => {
    const r = await request(app).post('/api/documents').set(auth(pat)).field('title', 'Ordonnance').field('kind', 'prescription').attach('file', pdf, { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(r.status).toBe(201); docId = r.body.id;
    expect((await request(app).post('/api/documents').set(auth(pat)).field('title', 'x').attach('file', Buffer.from('hi'), { filename: 'a.txt', contentType: 'text/plain' })).status).toBe(400);
    expect((await request(app).post('/api/documents').set(auth(pat)).field('title', 'x').attach('file', Buffer.from('not a pdf'), { filename: 'a.pdf', contentType: 'application/pdf' })).status).toBe(400);
  });
  it('lists mine, hides from others, returns a working url', async () => {
    expect((await request(app).get('/api/documents').set(auth(pat))).body.items.some((d: any) => d.id === docId)).toBe(true);
    expect((await request(app).get('/api/documents').set(auth(pat2))).body.items.length).toBe(0);
    expect((await request(app).get(`/api/documents/${docId}/url`).set(auth(pat2))).status).toBe(404);
    const u = await request(app).get(`/api/documents/${docId}/url`).set(auth(pat));
    expect(u.status).toBe(200);
    if (u.body.url.startsWith('/')) expect((await request(app).get(u.body.url)).status).toBe(200);
  });
  it('local files reject tampered links', async () => {
    const u = (await request(app).get(`/api/documents/${docId}/url`).set(auth(pat))).body.url as string;
    if (u.startsWith('/')) expect((await request(app).get(u.replace(/sig=[a-f0-9]+/, 'sig=00'))).status).toBe(403);
  });
  it('shares with a temp token: provider can open, patient cannot, revoke works', async () => {
    const sh = await request(app).post(`/api/documents/${docId}/shares`).set(auth(pat)).send({ ttlMinutes: 30 });
    expect(sh.status).toBe(201); shareToken = sh.body.token;
    expect((await request(app).get(`/api/shares/${shareToken}`).set(auth(doc))).status).toBe(200);
    expect((await request(app).get(`/api/shares/${shareToken}`).set(auth(pat2))).status).toBe(403);
    expect((await request(app).delete(`/api/shares/${shareToken}`).set(auth(pat2))).status).toBe(404);
    expect((await request(app).delete(`/api/shares/${shareToken}`).set(auth(pat))).status).toBe(200);
    expect((await request(app).get(`/api/shares/${shareToken}`).set(auth(doc))).status).toBe(404);
  });
  it('deletes a document', async () => {
    expect((await request(app).delete(`/api/documents/${docId}`).set(auth(pat2))).status).toBe(404);
    expect((await request(app).delete(`/api/documents/${docId}`).set(auth(pat))).status).toBe(200);
  });
});
