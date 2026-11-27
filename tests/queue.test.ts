import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';

const s = Date.now(); const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const A = (t: string) => ({ Authorization: `Bearer ${t}` });
const LAT = -55.0, LNG = -80.0;
const day = new Date(Date.now() + 5 * 86_400_000);
const at = (h: number, m = 0) => { const d = new Date(day); d.setUTCHours(h, m, 0, 0); return d.toISOString(); };
let pats: string[] = [], doc = '', doc2 = '', lab = '', pharm = '', provId = 0;
let ids: number[] = [];
const types = async (t: string) => (await request(app).get('/api/notifications').set(A(t)).query({ limit: 50 })).body.items.map((x: any) => x.type);
const mine = async (t: string) => {
  const r = await request(app).get('/api/appointments/mine').set(A(t));
  if (!r.body.items) throw new Error(`GET /appointments/mine -> ${r.status} ${JSON.stringify(r.body)}`); // تشخيص واضح بدل TypeError
  return r.body.items[0];
};

beforeAll(async () => {
  for (let i = 0; i < 4; i++) pats.push(await reg({ fullName: `Queue P${i}`, email: `t+q${i}${s}@test.dz` }));
  doc = await reg({ fullName: 'Doc Q', email: `t+qd${s}@test.dz`, role: 'doctor', provider: { name: 'Dr Q', wilaya: 'Test', specialtySlug: 'general' } });
  doc2 = await reg({ fullName: 'Doc Q2', email: `t+qe${s}@test.dz`, role: 'doctor', provider: { name: 'Dr Q2', wilaya: 'Test', specialtySlug: 'general' } });
  lab = await reg({ fullName: 'Lab Q', email: `t+ql${s}@test.dz`, role: 'lab', provider: { name: 'Lab Q', wilaya: 'Test', lat: LAT, lng: LNG } });
  pharm = await reg({ fullName: 'Ph Q', email: `t+qp${s}@test.dz`, role: 'pharmacy', provider: { name: 'Ph Q', wilaya: 'Test', lat: LAT + 0.001, lng: LNG } });
  provId = (await request(app).get('/api/me').set(A(doc))).body.provider.id;
});
afterAll(async () => {
  const sub = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
  await pool.query(`DELETE FROM request_targets WHERE request_id IN (SELECT id FROM requests WHERE patient_id IN ${sub})`);
  await pool.query(`DELETE FROM requests WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM notifications WHERE user_id IN ${sub}`);
  await pool.query(`DELETE FROM appointments WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM documents WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM providers WHERE user_id IN ${sub}`);
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});

describe('queue and turn notifications', () => {
  it('orders confirmed appointments by priority then time and exposes "ahead"', async () => {
    const times = [at(10), at(10, 30), at(11), at(12)];
    for (let i = 0; i < 4; i++) ids.push((await request(app).post('/api/appointments').set(A(pats[i])).send({ providerId: provId, scheduledAt: times[i] })).body.id);
    expect((await mine(pats[0])).ahead).toBeNull();
    await request(app).patch(`/api/appointments/${ids[3]}`).set(A(doc)).send({ priority: 'urgent' });
    // نؤكد الأعلى أولوية أولاً ثم الباقي بالترتيب، فيصل "حان دورك" لمن صار الأول و"اقترب" لمن خلفه
    for (const i of [3, 0, 1, 2]) await request(app).patch(`/api/appointments/${ids[i]}`).set(A(doc)).send({ status: 'confirmed' });
    const ahead: number[] = [];
    for (const p of pats) ahead.push(Number((await mine(p)).ahead)); // تتابعياً: قاعدة Clever Cloud المجانية تحدّ عدد الاتصالات
    expect(ahead).toEqual([1, 2, 3, 0]);
  });
  it('notifies "near" at two or fewer ahead and "turn" for the first, once', async () => {
    expect(await types(pats[3])).toContain('queue_turn');
    expect(await types(pats[0])).toContain('queue_near');
    expect(await types(pats[1])).toContain('queue_near');
    expect(await types(pats[2])).not.toContain('queue_near');
  });
  it('advances the queue when the doctor finishes a visit', async () => {
    await request(app).patch(`/api/appointments/${ids[3]}`).set(A(doc)).send({ status: 'done' });
    expect(await types(pats[0])).toContain('queue_turn');
    expect(await types(pats[2])).toContain('queue_near');
    const n = (await request(app).get('/api/notifications').set(A(pats[0])).query({ limit: 50 })).body.items.filter((x: any) => x.type === 'queue_turn');
    expect(n.length).toBe(1);
  });
  it('a cancelled appointment also moves the queue', async () => {
    await request(app).post(`/api/appointments/${ids[0]}/cancel`).set(A(pats[0]));
    expect(Number((await mine(pats[1])).ahead)).toBe(0);
    expect(await types(pats[1])).toContain('queue_turn');
  });
});

describe('check-in code (QR)', () => {
  let code = '', apptId = 0;
  it('patient gets a code; only that provider can preview and check in', async () => {
    apptId = (await request(app).post('/api/appointments').set(A(pats[0])).send({ providerId: provId, scheduledAt: at(15) })).body.id;
    code = (await mine(pats[0])).checkin_code;
    expect(code).toMatch(/^[a-f0-9]{12}$/);
    expect((await request(app).get(`/api/appointments/checkin/${code}`).set(A(doc2))).status).toBe(404);
    expect((await request(app).get(`/api/appointments/checkin/${code}`).set(A(pats[0]))).status).toBe(403);
    expect((await request(app).get('/api/appointments/checkin/zzz').set(A(doc))).status).toBe(400);
    const p = await request(app).get(`/api/appointments/checkin/${code}`).set(A(doc));
    expect(p.status).toBe(200); expect(p.body.patient_name).toBe('Queue P0');
  });
  it('checking in confirms a pending appointment and notifies the patient', async () => {
    const r = await request(app).post(`/api/appointments/checkin/${code}`).set(A(doc));
    expect(r.status).toBe(200);
    expect((await mine(pats[0])).status).toBe('confirmed');
    expect(await types(pats[0])).toContain('checked_in');
    await request(app).post(`/api/appointments/${apptId}/cancel`).set(A(pats[0]));
    expect((await request(app).post(`/api/appointments/checkin/${code}`).set(A(doc))).status).toBe(409);
  });
});

describe('electronic prescription', () => {
  let apptId = 0, rxId = 0, labId = 0;
  const items = [{ name: 'Amoxicilline 1g', dose: '1 cp', frequency: '2 fois/jour', duration: '7 jours' }];
  it('needs a confirmed or done appointment of that doctor', async () => {
    apptId = (await request(app).post('/api/appointments').set(A(pats[2])).send({ providerId: provId, scheduledAt: at(16) })).body.id;
    const send = (t: string, body: any = { items }) => request(app).post(`/api/appointments/${apptId}/prescription`).set(A(t)).send(body);
    expect((await send(doc)).status).toBe(409);
    await request(app).patch(`/api/appointments/${apptId}`).set(A(doc)).send({ status: 'confirmed' });
    expect((await send(doc2)).status).toBe(404);
    expect((await send(pats[2])).status).toBe(403);
    expect((await send(doc, { items: [] })).status).toBe(400);
    const r = await send(doc); expect(r.status).toBe(201); rxId = r.body.id;
    const l = await send(doc, { kind: 'lab_order', items: [{ name: 'NFS' }, { name: 'Glycémie' }] }); expect(l.status).toBe(201); labId = l.body.id;
  });
  it('lands in the patient account as structured content from the doctor', async () => {
    const d = (await request(app).get('/api/documents').set(A(pats[2]))).body.items;
    const rx = d.find((x: any) => x.id === rxId);
    expect(rx.source).toBe('doctor'); expect(rx.kind).toBe('prescription'); expect(rx.content.items[0].name).toBe('Amoxicilline 1g');
    expect(d.find((x: any) => x.id === labId).kind).toBe('lab_order');
    expect(await types(pats[2])).toContain('report_ready');
    const u = await request(app).get(`/api/documents/${rxId}/url`).set(A(pats[2]));
    expect(u.body.url).toBeNull(); expect(u.body.content.items.length).toBe(1);
  });
  it('the patient sends it on to a pharmacy / a lab, which read the content', async () => {
    const r1 = await request(app).post('/api/requests').set(A(pats[2])).send({ kind: 'prescription', documentId: rxId, lat: LAT, lng: LNG });
    expect(r1.status).toBe(201);
    await request(app).post(`/api/requests/${r1.body.id}/respond`).set(A(pharm)).send({ response: 'available' });
    const d1 = (await request(app).get(`/api/requests/inbox/${r1.body.id}`).set(A(pharm))).body;
    expect(d1.url).toBeNull(); expect(d1.content.items[0].name).toBe('Amoxicilline 1g');
    const r2 = await request(app).post('/api/requests').set(A(pats[2])).send({ kind: 'lab', documentId: labId, lat: LAT, lng: LNG });
    expect(r2.status).toBe(201);
    expect((await request(app).get(`/api/requests/inbox/${r2.body.id}`).set(A(lab))).body.content.items.length).toBe(2);
  });
  it('can be shared with a temporary code and deleted', async () => {
    const sh = await request(app).post(`/api/documents/${rxId}/shares`).set(A(pats[2])).send({ ttlMinutes: 30 });
    const v = await request(app).get(`/api/shares/${sh.body.token}`).set(A(doc));
    expect(v.status).toBe(200); expect(v.body.content.items[0].name).toBe('Amoxicilline 1g'); expect(v.body.url).toBeNull();
    expect((await request(app).delete(`/api/documents/${labId}`).set(A(pats[2]))).status).toBe(409);
  });
});
