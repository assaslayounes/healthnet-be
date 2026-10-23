import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';

const DOMAIN = 'demo.healthnet.dz', PASS = 'Demo@1234', LAT = 36.462, LNG = 7.426;
const spot = (i: number) => ({ lat: +(LAT + (((i * 37) % 100) - 50) / 2000).toFixed(6), lng: +(LNG + (((i * 53) % 100) - 50) / 2000).toFixed(6) });
const doctors: [string, string][] = [['د. سارة بوزيد', 'general'], ['د. أحمد حمدي', 'cardiology'], ['د. لمياء بن علي', 'dermatology'], ['د. كريم مرابط', 'pediatrics'],
  ['د. نادية شريف', 'gynecology'], ['د. يوسف عمراني', 'orthopedics'], ['د. ياسمين قريد', 'general'], ['د. محمد الأمين بلعيد', 'ent'],
  ['د. هدى سعيدي', 'ophthalmology'], ['د. رضا بوعلام', 'gastro'], ['د. سمير لعمامرة', 'neurology'], ['د. إلهام طالب', 'psychiatry']];
const dentists = ['د. عماد زروقي', 'د. ريما بن صالح', 'د. توفيق ساحلي'];
const pharmacies = ['صيدلية الأمل', 'صيدلية النور', 'صيدلية الشفاء', 'صيدلية الحياة', 'صيدلية المدينة', 'صيدلية الوئام'];
const labs = ['مخبر الشفاء للتحاليل', 'مخبر الأمل', 'مخبر الفجر'];

async function reset() {
  const sub = `(SELECT id FROM users WHERE email LIKE '%@${DOMAIN}')`;
  for (const q of [
    `DELETE FROM reviews WHERE patient_id IN ${sub} OR provider_id IN (SELECT id FROM providers WHERE user_id IN ${sub})`,
    `DELETE FROM request_targets WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN ${sub}) OR request_id IN (SELECT id FROM requests WHERE patient_id IN ${sub})`,
    `DELETE FROM requests WHERE patient_id IN ${sub}`, `DELETE FROM notifications WHERE user_id IN ${sub}`,
    `DELETE FROM appointments WHERE patient_id IN ${sub} OR provider_id IN (SELECT id FROM providers WHERE user_id IN ${sub})`,
    `DELETE FROM documents WHERE patient_id IN ${sub}`, `DELETE FROM providers WHERE user_id IN ${sub}`, `DELETE FROM users WHERE email LIKE '%@${DOMAIN}'`,
  ]) await pool.query(q);
  console.log('demo data removed');
}
async function user(role: string, name: string, email: string, hash: string) {
  const [ex]: any = await pool.query('SELECT id FROM users WHERE email=?', [email]);
  if (ex[0]) return null;
  const [r]: any = await pool.query('INSERT INTO users (role,full_name,email,phone,password_hash) VALUES (?,?,?,?,?)', [role, name, email, '0555000000', hash]);
  return r.insertId as number;
}
async function main() {
  if (process.argv.includes('--reset')) { await reset(); return pool.end(); }
  const hash = await bcrypt.hash(PASS, 10); let n = 0, i = 0;
  const [sp]: any = await pool.query('SELECT id,slug FROM specialties'); const spId = (s: string) => sp.find((x: any) => x.slug === s)?.id ?? null;
  const add = async (type: string, name: string, slug: string | null, spec?: string) => {
    i++; const uid = await user(type, name, `${slug ?? type}${i}@${DOMAIN}`, hash); if (!uid) return;
    const { lat, lng } = spot(i);
    const rating = type === 'pharmacy' || type === 'lab' ? 0 : +(4 + ((i * 7) % 10) / 10).toFixed(2);
    await pool.query(`INSERT INTO providers (user_id,type,specialty_id,name,wilaya,city,address,lat,lng,phone,consultation_price,rating_avg,rating_count,bio)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [uid, type, spec ? spId(spec) : null, name, 'قالمة', 'قالمة', `حي ${i}، قالمة`, lat, lng, '0555000000',
      type === 'doctor' ? 1500 + (i % 4) * 500 : type === 'dentist' ? 2000 : null, rating, rating ? 20 + i * 11 : 0, 'بيانات تجريبية']);
    n++;
  };
  for (const [name, spec] of doctors) await add('doctor', name, spec, spec);
  for (const name of dentists) await add('dentist', name, 'dentist');
  for (const name of pharmacies) await add('pharmacy', name, null);
  for (const name of labs) await add('lab', name, null);
  await user('patient', 'مريض تجريبي', `patient@${DOMAIN}`, hash);
  console.log(`seeded ${n} providers. Login: patient@${DOMAIN} / ${PASS} (providers: <slug><n>@${DOMAIN})`);
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
