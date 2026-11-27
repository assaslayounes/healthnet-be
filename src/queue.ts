import { pool } from './db.js';
import { notify } from './notify.js';
export const VISIT_MINUTES = 15;
/**
 * طابور اليوم لمقدم خدمة = مواعيده المؤكدة في اليوم نفسه، مرتبة بالأولوية ثم الوقت.
 * ينبّه من يسبقه شخصان أو أقل ("اقترب دورك") ومن صار الأول ("حان دورك")، مرة واحدة لكل مرحلة.
 */
export async function refreshQueue(providerId: number, when: Date | string) {
  const day = new Date(when).toISOString().slice(0, 10);
  const [rows]: any = await pool.query(
    `SELECT id,patient_id,notified_near,notified_turn FROM appointments
     WHERE provider_id=? AND status='confirmed' AND DATE(scheduled_at)=?
     ORDER BY FIELD(priority,'critical','urgent','normal'), scheduled_at, id`, [providerId, day]);
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    if (i === 0 && !a.notified_turn) {
      await notify(a.patient_id, 'queue_turn', 'حان دورك', 'لا أحد قبلك الآن', a.id);
      await pool.query('UPDATE appointments SET notified_turn=1, notified_near=1 WHERE id=?', [a.id]);
    } else if (i > 0 && i <= 2 && !a.notified_near) {
      await notify(a.patient_id, 'queue_near', 'اقترب دورك', `يسبقك ${i}`, a.id);
      await pool.query('UPDATE appointments SET notified_near=1 WHERE id=?', [a.id]);
    }
  }
}
