import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";

export type Database = LibSQLDatabase<typeof schema>;

function resolveDatabaseUrl(): string {
  // TURSO_* names are what the Vercel Turso integration injects.
  const configured = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL;
  if (configured) return configured;
  // Serverless filesystems are read-only except /tmp. This fallback is EPHEMERAL —
  // set DATABASE_URL to a Turso/libSQL URL in production.
  if (process.env.VERCEL || process.env.K_SERVICE) {
    console.warn("[db] DATABASE_URL not set — using ephemeral /tmp SQLite. Data will not persist.");
    return "file:/tmp/earlyedge.db";
  }
  return "file:./data/earlyedge.db";
}

type DbState = { client: Client; db: Database; ready: Promise<void> };

const globalForDb = globalThis as unknown as { __earlyedgeDb?: DbState };

function init(): DbState {
  const url = resolveDatabaseUrl();
  if (url.startsWith("file:")) {
    const filePath = url.slice("file:".length);
    mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || undefined });
  const db = drizzle(client, { schema });
  // Apply pending Drizzle migrations once per process (idempotent).
  const ready = migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") }).catch((err) => {
    globalForDb.__earlyedgeDb = undefined; // allow retry on next request
    throw err;
  });
  return { client, db, ready };
}

/** Returns a migrated Drizzle instance. Cached across hot reloads / warm invocations. */
export async function getDb(): Promise<Database> {
  if (!globalForDb.__earlyedgeDb) globalForDb.__earlyedgeDb = init();
  await globalForDb.__earlyedgeDb.ready;
  return globalForDb.__earlyedgeDb.db;
}
