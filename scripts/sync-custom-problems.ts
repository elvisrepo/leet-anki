import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { seedCustomProblems } from '../lib/db/seed-custom-problems';
try { process.loadEnvFile('.env'); } catch { /* Environment may already be supplied. */ }
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
const client = postgres(process.env.DATABASE_URL, { max: 1 });
async function main() {
  try {
    const saved = await seedCustomProblems(drizzle(client));
    const [summary] = await client`select count(*)::int as total from problem_list_memberships m join problem_lists l on l.id=m.list_id where l.slug='neetcode-150'`;
    console.log(JSON.stringify({ saved, neetcodeTotal: summary.total }));
  }
  finally { await client.end(); }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
