import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { createMockDrizzleDb } from './mock-db.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const hasPostgresConfig = Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME);

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

let db: NodePgDatabase<typeof schema>;

if (hasPostgresConfig) {
  try {
    const pool = createPool();
    db = drizzle(pool, { schema });
  } catch (err) {
    console.warn('[AI Studio] Database connection failed — using in-memory mock', err);
    db = createMockDrizzleDb() as unknown as NodePgDatabase<typeof schema>;
  }
} else {
  console.warn('[AI Studio] Database not configured (SQL_HOST missing) — using in-memory mock');
  db = createMockDrizzleDb() as unknown as NodePgDatabase<typeof schema>;
}

export { db };
