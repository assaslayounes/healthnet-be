import 'dotenv/config';
import { cleanupTestData } from './cleanup.js';
import { pool } from '../src/db.js';
/** ينظّف بقايا أي تشغيل سابق قبل البدء وبعد الانتهاء، فلا يتأثر ملف باختبار فشل قبله */
export async function setup() { await cleanupTestData(); }
export async function teardown() { await cleanupTestData(); await pool.end(); }
