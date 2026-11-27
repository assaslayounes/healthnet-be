import { pool } from '../src/db.js';
import { storage } from '../src/storage/index.js';
const SUB = "(SELECT id FROM users WHERE email LIKE 't+%@test.dz')";
const PROV = `(SELECT id FROM providers WHERE user_id IN ${SUB})`;
/** يحذف كل بيانات الاختبارات (حسابات t+*@test.dz وما يرتبط بها) بالترتيب الصحيح، حتى لو بقي منها شيء من تشغيل فاشل */
export async function cleanupTestData() {
  const [keys]: any = await pool.query(`SELECT file_key FROM documents WHERE patient_id IN ${SUB} AND file_key IS NOT NULL`);
  for (const k of keys) await storage.remove(k.file_key).catch(() => undefined);
  const steps = [
    `DELETE FROM reviews WHERE patient_id IN ${SUB} OR provider_id IN ${PROV}`,
    `DELETE FROM request_targets WHERE request_id IN (SELECT id FROM requests WHERE patient_id IN ${SUB}) OR provider_id IN ${PROV}`,
    `UPDATE requests SET accepted_provider_id=NULL WHERE accepted_provider_id IN ${PROV}`,
    `DELETE FROM requests WHERE patient_id IN ${SUB}`,
    `DELETE FROM notifications WHERE user_id IN ${SUB}`,
    `DELETE FROM appointments WHERE patient_id IN ${SUB} OR provider_id IN ${PROV}`,
    `DELETE FROM documents WHERE patient_id IN ${SUB}`,
    `DELETE FROM providers WHERE user_id IN ${SUB}`,
    "DELETE FROM users WHERE email LIKE 't+%@test.dz'",
  ];
  for (const q of steps) await pool.query(q);
}
