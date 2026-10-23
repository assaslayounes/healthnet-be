import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';

const stamp = Date.now();
const patient = { fullName: 'Test Patient', email: `t+p${stamp}@test.dz`, password: 'Passw0rd!x', role: 'patient' };
const pharmacy = { fullName: 'Test Pharm', email: `t+ph${stamp}@test.dz`, password: 'Passw0rd!x', role: 'pharmacy',
  provider: { name: 'Pharmacie Test', wilaya: 'Guelma', lat: 36.46, lng: 7.43 } };
let token = ''; let pToken = '';

afterAll(async () => {
  await pool.query("DELETE FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 't+%@test.dz')");
  await pool.query("DELETE FROM users WHERE email LIKE 't+%@test.dz'");
  await pool.end();
});

describe('auth', () => {
  it('registers a patient', async () => {
    const r = await request(app).post('/api/auth/register').send(patient);
    expect(r.status).toBe(201); expect(r.body.token).toBeTruthy(); token = r.body.token;
  });
  it('rejects duplicate email', async () => {
    expect((await request(app).post('/api/auth/register').send(patient)).status).toBe(409);
  });
  it('rejects weak/invalid input', async () => {
    expect((await request(app).post('/api/auth/register').send({ ...patient, email: 'x', password: '1' })).status).toBe(400);
  });
  it('requires provider info for provider roles', async () => {
    const { provider, ...bad } = pharmacy;
    expect((await request(app).post('/api/auth/register').send({ ...bad, email: `t+bad${stamp}@test.dz` })).status).toBe(400);
  });
  it('registers a pharmacy with provider profile', async () => {
    const r = await request(app).post('/api/auth/register').send(pharmacy);
    expect(r.status).toBe(201); pToken = r.body.token;
  });
  it('logs in and rejects wrong password', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: patient.email, password: patient.password })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: patient.email, password: 'nope-nope' })).status).toBe(401);
  });
  it('GET /me needs a token and returns the profile', async () => {
    expect((await request(app).get('/api/me')).status).toBe(401);
    const r = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(r.status).toBe(200); expect(r.body.email).toBe(patient.email); expect(r.body.password_hash).toBeUndefined();
  });
  it('patient cannot edit a provider profile, pharmacy can', async () => {
    expect((await request(app).patch('/api/providers/me').set('Authorization', `Bearer ${token}`).send({ isAvailableToday: false })).status).toBe(403);
    expect((await request(app).patch('/api/providers/me').set('Authorization', `Bearer ${pToken}`).send({ isAvailableToday: false })).status).toBe(200);
  });
});

describe('providers', () => {
  it('lists specialties', async () => {
    const r = await request(app).get('/api/specialties');
    expect(r.status).toBe(200); expect(r.body.length).toBeGreaterThanOrEqual(24);
  });
  it('searches pharmacies sorted by distance', async () => {
    const r = await request(app).get('/api/providers').query({ type: 'pharmacy', lat: 36.46, lng: 7.43 });
    expect(r.status).toBe(200); expect(Array.isArray(r.body.items)).toBe(true);
    expect(r.body.items.some((p: any) => p.name === 'Pharmacie Test')).toBe(true);
  });
  it('rejects bad query', async () => {
    expect((await request(app).get('/api/providers').query({ type: 'zzz' })).status).toBe(400);
  });
});
