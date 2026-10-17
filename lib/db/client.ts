import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
}

const globalForDb = globalThis as unknown as {
  sqlClient?: ReturnType<typeof postgres>;
};

const sql = globalForDb.sqlClient ?? postgres(url, { max: 5 });
if (process.env.NODE_ENV !== 'production') {
  globalForDb.sqlClient = sql;
}

export const db = drizzle(sql, { schema });

export const closeDb = () => sql.end();
