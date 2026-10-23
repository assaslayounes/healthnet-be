import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';

const s = Date.now(); const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const A = (t: string) => ({ Authorization: `Bearer ${t}` });
const today = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
let p1 = '', p2 = '', ph = '', medId = 0;

beforeAll(async () => {
  p1 = await reg({ fullName: 'Chronic One', email: `t+h1${s}@test.dz` });
  p2 = await reg({ fullName: 'Chronic Two', email: `t+h2${s}@test.dz` });
  ph = await reg({ fullName: 'Ph H', email: `t+h3${s}@test.dz`, role: 'pharmacy', provider: { name: 'Ph H', wilaya: 'Guelma' } });
});
afterAll(async () => {
  const sub = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
  await pool.query(`DELETE FROM providers WHERE user_id IN ${sub}`);
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});

describe('conditions', () => {
  it('rejects unknown codes and non-patients', async () => {
    expect((await request(app).put('/api/health/conditions').set(A(p1)).send({ conditions: ['diabetes', 'zzz'] })).status).toBe(400);
    expect((await request(app).get('/api/health/conditions').set(A(ph))).status).toBe(403);
  });
  it('sets, reads, dedupes and clears', async () => {
    await request(app).put('/api/health/conditions').set(A(p1)).send({ conditions: ['diabetes', 'hypertension', 'diabetes'] });
    expect((await request(app).get('/api/health/conditions').set(A(p1))).body.conditions).toEqual(['diabetes', 'hypertension']);
    await request(app).put('/api/health/conditions').set(A(p1)).send({ conditions: [] });
    expect((await request(app).get('/api/health/conditions').set(A(p1))).body.conditions).toEqual([]);
  });
});

describe('medications & reminders', () => {
  it('validates times and creates a medication', async () => {
    expect((await request(app).post('/api/medications').set(A(p1)).send({ name: 'Metformine', times: ['25:00'] })).status).toBe(400);
    const r = await request(app).post('/api/medications').set(A(p1)).send({ name: 'Metformine', dose: '850 mg', times: ['20:00', '08:00', '08:00'] });
    expect(r.status).toBe(201); medId = r.body.id;
    expect((await request(app).get('/api/medications').set(A(p1))).body.items[0].times).toEqual(['08:00', '20:00']);
  });
  it('builds today schedule sorted by time, excluding expired medications', async () => {
    await request(app).post('/api/medications').set(A(p1)).send({ name: 'Old', times: ['09:00'], startDate: '2020-01-01', endDate: yesterday });
    const r = await request(app).get('/api/medications/schedule').set(A(p1)).query({ date: today });
    expect(r.body.items.map((i: any) => i.time)).toEqual(['08:00', '20:00']);
    expect(r.body.items.every((i: any) => i.taken === false)).toBe(true);
  });
  it('marks a dose taken (idempotent), rejects bad time, and can undo', async () => {
    expect((await request(app).post(`/api/medications/${medId}/taken`).set(A(p1)).send({ date: today, time: '10:00' })).status).toBe(400);
    for (let i = 0; i < 2; i++) expect((await request(app).post(`/api/medications/${medId}/taken`).set(A(p1)).send({ date: today, time: '08:00' })).status).toBe(200);
    let r = await request(app).get('/api/medications/schedule').set(A(p1)).query({ date: today });
    expect(r.body.items.map((i: any) => i.taken)).toEqual([true, false]);
    await request(app).delete(`/api/medications/${medId}/taken`).set(A(p1)).query({ date: today, time: '08:00' });
    r = await request(app).get('/api/medications/schedule').set(A(p1)).query({ date: today });
    expect(r.body.items.map((i: any) => i.taken)).toEqual([false, false]);
  });
  it("another patient cannot touch it and doesn't see it", async () => {
    expect((await request(app).patch(`/api/medications/${medId}`).set(A(p2)).send({ dose: 'x' })).status).toBe(404);
    expect((await request(app).delete(`/api/medications/${medId}`).set(A(p2))).status).toBe(404);
    expect((await request(app).get('/api/medications/schedule').set(A(p2)).query({ date: today })).body.items).toEqual([]);
  });
  it('updates then deletes', async () => {
    expect((await request(app).patch(`/api/medications/${medId}`).set(A(p1)).send({ times: ['07:30'] })).status).toBe(200);
    expect((await request(app).get('/api/medications').set(A(p1))).body.items.find((m: any) => m.id === medId).times).toEqual(['07:30']);
    expect((await request(app).delete(`/api/medications/${medId}`).set(A(p1))).status).toBe(200);
  });
});
