import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';

const s = Date.now(); const pw = 'Passw0rd!x';
const reg = async (body: any) => (await request(app).post('/api/auth/register').send({ password: pw, ...body })).body.token as string;
const A = (t: string) => ({ Authorization: `Bearer ${t}` });
let p1 = '', p2 = '', p3 = '', doc = '', pid = 0;
const when = (d: number) => new Date(Date.now() + 86_400_000 * d).toISOString();

beforeAll(async () => {
  p1 = await reg({ fullName: 'Ali Reviewer', email: `t+b4a${s}@test.dz` });
  p2 = await reg({ fullName: 'Sara Other', email: `t+b4b${s}@test.dz` });
  p3 = await reg({ fullName: 'Omar Third', email: `t+b4c${s}@test.dz` });
  doc = await reg({ fullName: 'Doc B4', email: `t+b4d${s}@test.dz`, role: 'doctor', provider: { name: 'Dr B4', wilaya: 'Guelma', specialtySlug: 'general' } });
  pid = (await request(app).get('/api/me').set(A(doc))).body.provider.id;
});
afterAll(async () => {
  const sub = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
  await pool.query(`DELETE FROM reviews WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM notifications WHERE user_id IN ${sub}`);
  await pool.query(`DELETE FROM appointments WHERE patient_id IN ${sub}`);
  await pool.query(`DELETE FROM providers WHERE user_id IN ${sub}`);
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});

describe('double booking', () => {
  it('two simultaneous bookings of one slot: exactly one wins', async () => {
    const at = when(3);
    const [a, b] = await Promise.all([
      request(app).post('/api/appointments').set(A(p1)).send({ providerId: pid, scheduledAt: at }),
      request(app).post('/api/appointments').set(A(p2)).send({ providerId: pid, scheduledAt: at }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });
  it('a cancelled slot can be booked again', async () => {
    const at = when(4);
    const a = await request(app).post('/api/appointments').set(A(p1)).send({ providerId: pid, scheduledAt: at });
    await request(app).post(`/api/appointments/${a.body.id}/cancel`).set(A(p1));
    expect((await request(app).post('/api/appointments').set(A(p2)).send({ providerId: pid, scheduledAt: at })).status).toBe(201);
  });
});

describe('reviews', () => {
  it('needs a completed visit', async () => {
    expect((await request(app).post(`/api/providers/${pid}/reviews`).set(A(p3)).send({ rating: 5 })).status).toBe(403);
  });
  it('after a done appointment: reviews, updates own review, avg is recomputed', async () => {
    const a = await request(app).post('/api/appointments').set(A(p1)).send({ providerId: pid, scheduledAt: when(5) });
    await request(app).patch(`/api/appointments/${a.body.id}`).set(A(doc)).send({ status: 'done' });
    expect((await request(app).post(`/api/providers/${pid}/reviews`).set(A(p1)).send({ rating: 0 })).status).toBe(400);
    expect((await request(app).post(`/api/providers/${pid}/reviews`).set(A(p1)).send({ rating: 4, comment: 'جيد' })).status).toBe(201);
    let p = (await request(app).get(`/api/providers/${pid}`)).body;
    expect(Number(p.rating_avg)).toBe(4); expect(p.rating_count).toBe(1);
    await request(app).post(`/api/providers/${pid}/reviews`).set(A(p1)).send({ rating: 2 });
    p = (await request(app).get(`/api/providers/${pid}`)).body;
    expect(Number(p.rating_avg)).toBe(2); expect(p.rating_count).toBe(1);
  });
  it('lists reviews with first name only, and the owner can delete', async () => {
    const l = await request(app).get(`/api/providers/${pid}/reviews`);
    expect(l.body.items[0].patient_first_name).toBe('Ali'); expect(l.body.items[0].patient_id).toBeUndefined();
    expect((await request(app).delete(`/api/providers/${pid}/reviews/mine`).set(A(p2))).status).toBe(404);
    expect((await request(app).delete(`/api/providers/${pid}/reviews/mine`).set(A(p1))).status).toBe(200);
    expect((await request(app).get(`/api/providers/${pid}`)).body.rating_count).toBe(0);
  });
});

describe('featured', () => {
  it('returns doctors sorted by rating', async () => {
    const r = await request(app).get('/api/providers/featured').query({ limit: 5 });
    expect(r.status).toBe(200);
    const v = r.body.items.map((x: any) => Number(x.rating_avg));
    expect(v).toEqual([...v].sort((x, y) => y - x));
  });
});
