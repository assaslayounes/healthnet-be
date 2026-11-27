/** عمود JSON قد يعيده المشغّل نصاً (MariaDB) أو كائناً (MySQL 8) */
export const parseContent = (v: unknown): any => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);
