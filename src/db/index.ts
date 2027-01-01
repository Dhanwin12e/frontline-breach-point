import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

// The pool and the drizzle instance are created on first use rather than at
// import time: `next build` imports this module to collect page data, and the
// build environment has no DATABASE_URL. At runtime, a query with no
// DATABASE_URL still fails with the same "DATABASE_URL is required" error.
let instance: { pool: Pool; db: NodePgDatabase<Record<string, never>> } | undefined;

function get(): { pool: Pool; db: NodePgDatabase<Record<string, never>> } {
  instance ??= create();
  return instance;
}

function create(): { pool: Pool; db: NodePgDatabase<Record<string, never>> } {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  const pool = globalForDb.__arenaNextJsPostgresqlPool ?? new Pool({ connectionString: databaseUrl });
  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }
  return { pool, db: drizzle(pool) };
}

export const pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const p = get().pool;
    const value = Reflect.get(p as object, prop, p);
    return typeof value === "function" ? value.bind(p) : value;
  },
  has(_target, prop) {
    return prop in get().pool;
  },
});

export const db = new Proxy({} as NodePgDatabase<Record<string, never>>, {
  get(_target, prop) {
    const d = get().db;
    const value = Reflect.get(d as object, prop, d);
    return typeof value === "function" ? value.bind(d) : value;
  },
  has(_target, prop) {
    return prop in get().db;
  },
});
