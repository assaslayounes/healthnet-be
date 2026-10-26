import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';
import { storage } from '../src/storage/index.js';

const s = Date.now(); const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const A = (t: string) => ({ Authorization: `Bearer ${t}` });
const me = async (t: string) => (await request(app).get('/api/me').set(A(t))).body;
const LAT = -45.0, LNG = -70.0;
const pdf = (txt: string) => Buffer.from(`%PDF-1.4 ${txt}`);
const up = (t: string, title: string) => request(app).post('/api/documents').set(A(t)).field('title', title).field('kind', 'report')
  .attach('file', pdf(title), { filename: 'a.pdf', contentType: 'application/pdf' });
let pat = '', pat2 = '', lab = '', lab2 = '', doc = '', doc2 = '';
let patId = 0, docProvId = 0, docA = 0, docB = 0, reqId = 0, apptId = 0;

beforeAll(async () => {
  pat = await reg({ fullName: 'Rec Patient', email: `t+r1${s}@test.dz` }); pat2 = await reg({ fullName: 'Rec Other', email: `t+r2${s}@test.dz` });
  lab = await reg({ fullName: 'Lab One', email: `t+r3${s}@test.dz`, role: 'lab', provider: { name: 'Lab R1', wilaya: 'Test', lat: LAT + 0.001, lng: LNG } });
  lab2 = await reg({ fullName: 'Lab Two', email: `t+r4${s}@test.dz`, role: 'lab', provider: { name: 'Lab R2', wilaya: 'Test', lat: LAT + 0.002, lng: LNG } });
  doc = await reg({ fullName: 'Doc One', email: `t+r5${s}@test.dz`, role: 'doctor', provider: { name: 'Dr R1', wilaya: 'Test', specialtySlug: 'general' } });
  doc2 = await reg({ fullName: 'Doc Two', email: `t+r6${s}@test.dz`, role: 'doctor', provider: { name: 'Dr R2', wilaya: 'Test', specialtySlug: 'general' } });
  patId = (await me(pat)).id; docProvId = (await me(doc)).provider.id;
  docA = (await up(pat, 'Doc A')).body.id; docB = (await up(pat, 'Doc B')).body.id;
});
afterAll(async () => {
  const sub = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
  const [keys]: any = await pool.query(`SELECT file_key FROM documents WHERE patient_id IN ${sub}`);
  for (const k of keys) await storage.remove(k.file_key).catch(() => {});
  await pool.query(`DELETE FROM request_targets WHERE request_id IN (SELECT id FROM requests WHERE patient_id IN ${sub})`);
  await pool.query(`DELETE FROM requests WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM notifications WHERE user_id IN ${sub}`);
  await pool.query(`DELETE FROM appointments WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM documents WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM providers WHERE user_id IN ${sub}`);
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});

describe('lab result', () => {
  it('only the lab that holds the request can upload the result', async () => {
    const r = await request(app).post('/api/requests').set(A(pat)).send({ kind: 'lab', documentId: docA, lat: LAT, lng: LNG });
    expect(r.status).toBe(201); reqId = r.body.id;
    const file = (t: string) => request(app).post(`/api/requests/${reqId}/result`).set(A(t)).attach('file', pdf('res'), { filename: 'r.pdf', contentType: 'application/pdf' });
    expect((await file(lab)).status).toBe(403);
    await request(app).post(`/api/requests/${reqId}/respond`).set(A(lab)).send({ response: 'available' });
    expect((await file(lab2)).status).toBe(403);
    expect((await file(pat)).status).toBe(403);
    expect((await request(app).post(`/api/requests/${reqId}/result`).set(A(lab)).attach('file', Buffer.from('x'), { filename: 'r.txt', contentType: 'text/plain' })).status).toBe(400);
    expect((await file(lab)).status).toBe(201);
  });
  it('lands in the patient file with its source, and notifies the patient', async () => {
    const d = (await request(app).get('/api/documents').set(A(pat))).body.items;
    const res = d.find((x: any) => x.kind === 'lab_result');
    expect(res.source).toBe('lab');
    const n = (await request(app).get('/api/notifications').set(A(pat))).body.items;
    expect(n.some((x: any) => x.type === 'result_ready')).toBe(true);
    expect((await request(app).get('/api/documents').set(A(pat2))).body.items.length).toBe(0);
  });
});

describe('doctor report', () => {
  const rep = (t: string, f: any = {}) => request(app).post(`/api/appointments/${apptId}/report`).set(A(t)).field('title', 'Compte rendu').field('kind', f.kind ?? 'report')
    .attach('file', pdf('rep'), { filename: 'r.pdf', contentType: 'application/pdf' });
  it('needs a completed appointment owned by that doctor', async () => {
    apptId = (await request(app).post('/api/appointments').set(A(pat)).send({ providerId: docProvId, scheduledAt: new Date(Date.now() + 86_400_000 * 2).toISOString() })).body.id;
    expect((await rep(doc)).status).toBe(409);
    await request(app).patch(`/api/appointments/${apptId}`).set(A(doc)).send({ status: 'done' });
    expect((await rep(doc2)).status).toBe(404);
    expect((await rep(pat)).status).toBe(403);
    expect((await request(app).post(`/api/appointments/${apptId}/report`).set(A(doc)).attach('file', pdf('x'), { filename: 'r.pdf', contentType: 'application/pdf' })).status).toBe(400);
  });
  it('adds a report and a prescription to the patient file', async () => {
    expect((await rep(doc)).status).toBe(201);
    expect((await rep(doc, { kind: 'prescription' })).status).toBe(201);
    const d = (await request(app).get('/api/documents').set(A(pat))).body.items.filter((x: any) => x.source === 'doctor');
    expect(d.map((x: any) => x.kind).sort()).toEqual(['prescription', 'report']);
  });
});

describe('temporary access grants', () => {
  let grantId = 0;
  it('lets the doctor see only the selected document', async () => {
    const g = await request(app).post('/api/access-grants').set(A(pat)).send({ providerId: docProvId, documentIds: [docA], days: 3 });
    expect(g.status).toBe(201); grantId = g.body.id;
    expect((await request(app).get('/api/access/patients').set(A(doc))).body.items.some((p: any) => p.patient_id === patId)).toBe(true);
    const list = (await request(app).get(`/api/access/patients/${patId}/documents`).set(A(doc))).body.items;
    expect(list.map((x: any) => x.id)).toEqual([docA]);
    expect((await request(app).get(`/api/access/documents/${docA}/url`).set(A(doc))).status).toBe(200);
    expect((await request(app).get(`/api/access/documents/${docB}/url`).set(A(doc))).status).toBe(404);
  });
  it('gives nothing to others and rejects foreign documents', async () => {
    expect((await request(app).get(`/api/access/patients/${patId}/documents`).set(A(doc2))).body.items).toEqual([]);
    expect((await request(app).get(`/api/access/documents/${docA}/url`).set(A(doc2))).status).toBe(404);
    expect((await request(app).get(`/api/access/patients/${patId}/documents`).set(A(pat))).status).toBe(403);
    expect((await request(app).post('/api/access-grants').set(A(pat2)).send({ providerId: docProvId, documentIds: [docA] })).status).toBe(404);
  });
  it('lists grants as active, then the patient revokes', async () => {
    expect((await request(app).get('/api/access-grants').set(A(pat))).body.items.find((x: any) => x.id === grantId).active).toBe(1);
    expect((await request(app).delete(`/api/access-grants/${grantId}`).set(A(pat2))).status).toBe(404);
    expect((await request(app).delete(`/api/access-grants/${grantId}`).set(A(pat))).status).toBe(200);
    expect((await request(app).get(`/api/access/patients/${patId}/documents`).set(A(doc))).body.items).toEqual([]);
    expect((await request(app).get(`/api/access/documents/${docA}/url`).set(A(doc))).status).toBe(404);
    expect((await request(app).get('/api/access-grants').set(A(pat))).body.items.find((x: any) => x.id === grantId).active).toBe(0);
  });
  it('"all" scope covers documents added later; expired grants give nothing', async () => {
    await request(app).post('/api/access-grants').set(A(pat)).send({ providerId: docProvId });
    const docC = (await up(pat, 'Doc C')).body.id;
    expect((await request(app).get(`/api/access/documents/${docC}/url`).set(A(doc))).status).toBe(200);
    await pool.query('UPDATE access_grants SET expires_at=? WHERE patient_id=?', [new Date(Date.now() - 1000), patId]);
    expect((await request(app).get(`/api/access/patients/${patId}/documents`).set(A(doc))).body.items).toEqual([]);
    expect((await request(app).get('/api/access/patients').set(A(doc))).body.items).toEqual([]);
  });
});
