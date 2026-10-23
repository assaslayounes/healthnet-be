import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';
// الاستعمال: npm run admin:create -- admin@healthnet.dz 'كلمة-مرور-قوية'
const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) { console.error('usage: npm run admin:create -- <email> <password (8+ chars)>'); process.exit(1); }
const hash = await bcrypt.hash(password, 10);
const [ex]: any = await pool.query('SELECT id FROM users WHERE email=?', [email.toLowerCase()]);
if (ex[0]) await pool.query("UPDATE users SET role='admin', password_hash=? WHERE id=?", [hash, ex[0].id]);
else await pool.query("INSERT INTO users (role,full_name,email,password_hash) VALUES ('admin','Admin',?,?)", [email.toLowerCase(), hash]);
console.log(`admin ready: ${email}`);
await pool.end();
