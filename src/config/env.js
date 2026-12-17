import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const rawSecret = process.env.SESSION_SECRET;
// Ephemeral fallback secret for local dev when .env is absent; never hardcode a static production secret
const runtimeSessionSecret =
  rawSecret && rawSecret.length >= 24 && !rawSecret.startsWith('replace_with_')
    ? rawSecret
    : crypto.randomBytes(32).toString('hex');

export const env = {
  rootDir: ROOT_DIR,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  corsOrigin: process.env.CORS_ORIGIN || process.env.RENDER_EXTERNAL_URL || '*',
  dbClient: (process.env.DB_CLIENT || 'sqlite').toLowerCase(),
  sqlitePath: path.resolve(ROOT_DIR, process.env.SQLITE_PATH || './database/data/cuet_compass.sqlite'),
  databaseUrl: process.env.DATABASE_URL || '',
  mysql: {
    host: process.env.MYSQL_HOST || 'localhost',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_USER || '',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'cuet_compass'
  },
  sessionSecret: runtimeSessionSecret,
  hasConfiguredSessionSecret: Boolean(rawSecret && rawSecret.length >= 24 && !rawSecret.startsWith('replace_with_')),
  adminEmail: process.env.ADMIN_EMAIL || 'admin@cuetcompass.local',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  dataGovApiKey: process.env.DATA_GOV_API_KEY || ''
};
