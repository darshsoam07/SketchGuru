import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// Legacy PostgreSQL guest transport (scheduled for removal in Phase 2).
// The connection is created lazily so that `next build` and the FastAPI-backed runtime do not require DATABASE_URL.
// Behaviour when the guest transport is actually used without DATABASE_URL is unchanged: it fails with the same error.

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

let cachedDb: NodePgDatabase | undefined;

function connect(): NodePgDatabase {
  if (cachedDb) return cachedDb;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  const pool = globalForDb.__arenaNextJsPostgresqlPool ?? new Pool({ connectionString: databaseUrl });
  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }
  cachedDb = drizzle(pool);
  return cachedDb;
}

export const db: NodePgDatabase = new Proxy({} as NodePgDatabase, {
  get(_target, property) {
    const real = connect();
    const value = Reflect.get(real, property, real) as unknown;
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value;
  },
});
