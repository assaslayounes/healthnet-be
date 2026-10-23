import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';
import { storage } from '../src/storage/index.js';

const s = Date.now(); const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const A = (t: string) => ({ Authorization: `Bearer ${t}` });
const me = async (t: string) => (await request(app).get('/api/me').set(A(t))).body.provider.id as number;
// إحداثيات معزولة (بعيدة عن بيانات seed في قالمة) حتى لا تتأثر الاختبارات بالبيانات التجريبية
const LAT = -30.0, LNG = -60.0;
const pharmacy = (n: string, d: number, lat = LAT + d, lng = LNG) =>
  reg({ fullName: `Ph ${n}`, email: `t+b3${n}${s}@test.dz`, role: 'pharmacy', provider: { name: `Pharm ${n}`, wilaya: 'Guelma', lat, lng } });
let pat = '', pat2 = '', pA = '', pB = '', pC = '', pD = '', lab = '', pFar = '';
let idB = 0, idA = 0, docId = 0, reqId = 0;
const geo = { lat: LAT, lng: LNG };

beforeAll(async () => {
  pat = await reg({ fullName: 'Pat B3', email: `t+b3p${s}@test.dz` });
  pat2 = await reg({ fullName: 'Pat B3b', email: `t+b3q${s}@test.dz` });
  pA = await pharmacy('A', 0.001); pB = await pharmacy('B', 0.002); pC = await pharmacy('C', 0.003); pD = await pharmacy('D', 0.004);
  pFar = await pharmacy('Far', 0, 36.75, 3.06);
  lab = await reg({ fullName: 'Lab B3', email: `t+b3l${s}@test.dz`, role: 'lab', provider: { name: 'Lab B3', wilaya: 'Guelma', lat: LAT + 0.001, lng: LNG } });
  idA = await me(pA); idB = await me(pB);
  const d = await request(app).post('/api/documents').set(A(pat)).field('title', 'Ordonnance').field('kind', 'prescription')
    .attach('file', Buffer.from('%PDF-1.4 b3'), { filename: 'o.pdf', contentType: 'application/pdf' });
  docId = d.body.id;
});
afterAll(async () => {
  const sub = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
  const [keys]: any = await pool.query(`SELECT file_key FROM documents WHERE patient_id IN ${sub}`);
  for (const k of keys) await storage.remove(k.file_key).catch(() => {});
  await pool.query(`DELETE FROM request_targets WHERE request_id IN (SELECT id FROM requests WHERE patient_id IN ${sub})`);
  await pool.query(`DELETE FROM requests WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM notifications WHERE user_id IN ${sub}`);
  await pool.query(`DELETE FROM documents WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM providers WHERE user_id IN ${sub}`);
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});
const create = (extra: any = {}) => request(app).post('/api/requests').set(A(pat)).send({ kind: 'prescription', documentId: docId, ...geo, ...extra });

describe('create request', () => {
  it('targets the 3 nearest pharmacies, skipping far ones', async () => {
    const r = await create(); expect(r.status).toBe(201); reqId = r.body.id;
    expect(r.body.targets.map((t: any) => t.providerId).sort()).toEqual([idA, idB, await me(pC)].sort());
    expect(r.body.targets[0].distanceKm).toBeLessThan(r.body.targets[2].distanceKm);
  });
  it('validates ownership, priority, role and area', async () => {
    expect((await request(app).post('/api/requests').set(A(pat2)).send({ kind: 'prescription', documentId: docId, ...geo })).status).toBe(404);
    expect((await create({ priority: 'critical' })).status).toBe(400);
    expect((await request(app).post('/api/requests').set(A(pA)).send({ kind: 'prescription', documentId: docId, ...geo })).status).toBe(403);
    expect((await create({ lat: 0, lng: 0 })).status).toBe(404);
  });
  it('lab requests go to labs only', async () => {
    const r = await create({ kind: 'lab' }); expect(r.status).toBe(201); expect(r.body.targets.length).toBe(1);
  });
});

describe('inbox', () => {
  it('shows the request only to its targets, with a working document url', async () => {
    expect((await request(app).get('/api/requests/inbox').set(A(pA))).body.items.some((i: any) => i.request_id === reqId)).toBe(true);
    expect((await request(app).get('/api/requests/inbox').set(A(pD))).body.items.some((i: any) => i.request_id === reqId)).toBe(false);
    expect((await request(app).get(`/api/requests/inbox/${reqId}`).set(A(pD))).status).toBe(404);
    const d = await request(app).get(`/api/requests/inbox/${reqId}`).set(A(pA));
    expect(d.status).toBe(200); expect(d.body.file_key).toBeUndefined();
    if (d.body.url.startsWith('/')) expect((await request(app).get(d.body.url)).status).toBe(200);
  });
  it('patients cannot use the inbox', async () => {
    expect((await request(app).get('/api/requests/inbox').set(A(pat))).status).toBe(403);
  });
});

describe('responses', () => {
  it('partial keeps it open, first full "available" claims it, late ones get 409', async () => {
    expect((await request(app).post(`/api/requests/${reqId}/respond`).set(A(pA)).send({ response: 'partial', note: '3/4' })).body.accepted).toBe(false);
    expect((await request(app).get(`/api/requests/${reqId}`).set(A(pat))).body.status).toBe('open');
    const b = await request(app).post(`/api/requests/${reqId}/respond`).set(A(pB)).send({ response: 'available' });
    expect(b.status).toBe(200); expect(b.body.accepted).toBe(true);
    const d = (await request(app).get(`/api/requests/${reqId}`).set(A(pat))).body;
    expect(d.status).toBe('accepted'); expect(d.accepted_provider_id).toBe(idB);
    expect((await request(app).post(`/api/requests/${reqId}/respond`).set(A(pC)).send({ response: 'available' })).status).toBe(409);
    expect((await request(app).post(`/api/requests/${reqId}/respond`).set(A(pD)).send({ response: 'available' })).status).toBe(404);
  });
  it('patient was notified', async () => {
    const n = await request(app).get('/api/notifications').set(A(pat));
    expect(n.body.items.some((i: any) => i.type === 'request_accepted')).toBe(true);
  });
  it('patient can choose a partial provider, once, and only their own request', async () => {
    const r = (await create()).body.id;
    await request(app).post(`/api/requests/${r}/respond`).set(A(pA)).send({ response: 'partial' });
    expect((await request(app).post(`/api/requests/${r}/accept`).set(A(pat2)).send({ providerId: idA })).status).toBe(404);
    expect((await request(app).post(`/api/requests/${r}/accept`).set(A(pat)).send({ providerId: idB })).status).toBe(400);
    expect((await request(app).post(`/api/requests/${r}/accept`).set(A(pat)).send({ providerId: idA })).status).toBe(200);
    expect((await request(app).post(`/api/requests/${r}/accept`).set(A(pat)).send({ providerId: idA })).status).toBe(409);
  });
});

describe('expand & close', () => {
  it('expands once to the next pharmacy, then finds none, then closes', async () => {
    const r = (await create()).body.id;
    const e = await request(app).post(`/api/requests/${r}/expand`).set(A(pat)).send({ ...geo, extra: 3 });
    expect(e.status).toBe(200); expect(e.body.added).toBe(1);
    expect((await request(app).post(`/api/requests/${r}/expand`).set(A(pat)).send({ ...geo })).status).toBe(404);
    expect((await request(app).get(`/api/requests/${r}`).set(A(pat))).body.targets.length).toBe(4);
    expect((await request(app).post(`/api/requests/${r}/close`).set(A(pat))).status).toBe(200);
    expect((await request(app).post(`/api/requests/${r}/respond`).set(A(pA)).send({ response: 'available' })).status).toBe(409);
    expect((await request(app).post(`/api/requests/${r}/close`).set(A(pat))).status).toBe(409);
  });
  it('lists my requests', async () => {
    const m = await request(app).get('/api/requests/mine').set(A(pat));
    expect(m.status).toBe(200); expect(m.body.items.length).toBeGreaterThanOrEqual(3);
  });
});
