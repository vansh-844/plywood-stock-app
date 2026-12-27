import type { ClientConfig } from "pg";

/**
 * How every part of the app connects. Away from this computer the connection is always encrypted and the
 * server's certificate is checked. Supabase signs its own: put the text of its root certificate in DATABASE_CA,
 * and leave sslmode out of the address, because it would win over this.
 */
export function pgConfig(url: string): ClientConfig {
  const { hostname, searchParams } = new URL(url);
  const local = ["localhost", "127.0.0.1", "db", "postgres"].includes(hostname);
  if (local || searchParams.has("sslmode")) return { connectionString: url };
  return { connectionString: url, ssl: { ca: process.env.DATABASE_CA?.replace(/\\n/g, "\n") || undefined, rejectUnauthorized: true } };
}
