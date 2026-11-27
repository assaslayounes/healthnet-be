import mysql from 'mysql2/promise';
import { env } from './env.js';
const e = process.env;
void env;
export const pool = mysql.createPool({
  host: e.MYSQL_ADDON_HOST, port: Number(e.MYSQL_ADDON_PORT || 3306),
  user: e.MYSQL_ADDON_USER, password: e.MYSQL_ADDON_PASSWORD, database: e.MYSQL_ADDON_DB,
  connectionLimit: Number(e.DB_POOL_SIZE || 3), charset: 'utf8mb4', timezone: 'Z',
});
