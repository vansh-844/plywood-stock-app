/**
 * Creates the app's limited database role and runs the SQL files in db/migrations once each.
 *   npm run db:migrate
 * DATABASE_ADMIN_URL: an account that may create tables and roles.
 * DATABASE_URL: the account the app uses. Its name must be shop_app (Supabase's pooler adds ".project").
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { pgConfig } from "../src/lib/pg-config";

export async function migrate(adminUrl: string, appUrl: string, log: (s: string) => void = console.log) {
  const app = new URL(appUrl);
  if (decodeURIComponent(app.username).split(".")[0] !== "shop_app") throw new Error("DATABASE_URL must sign in as shop_app");
  const password = decodeURIComponent(app.password);
  if (!password) throw new Error("DATABASE_URL needs a password for shop_app");

  const db = new pg.Client(pgConfig(adminUrl));
  await db.connect();
  try {
    await db.query("select pg_advisory_lock(727274)");
    const role = await db.query("select rolsuper or rolbypassrls as too_strong from pg_roles where rolname = 'shop_app'");
    if (role.rows[0]?.too_strong) throw new Error("shop_app must not be a superuser or bypass row-level security");
    await db.query(`${role.rowCount ? "alter" : "create"} role shop_app login password ${db.escapeLiteral(password)}`);
    await db.query("create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())");
    await db.query("alter table schema_migrations enable row level security");
    const done = new Set((await db.query("select name from schema_migrations")).rows.map((r) => r.name));
    const dir = path.join(process.cwd(), "db/migrations");
    for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await db.query("begin");
      try {
        await db.query(fs.readFileSync(path.join(dir, name), "utf8"));
        await db.query("insert into schema_migrations (name) values ($1)", [name]);
        await db.query("commit");
      } catch (e) {
        await db.query("rollback");
        throw e;
      }
      log(`applied ${name}`);
    }
  } finally {
    await db.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const { DATABASE_ADMIN_URL, DATABASE_URL } = process.env;
  if (!DATABASE_ADMIN_URL || !DATABASE_URL) throw new Error("Set DATABASE_ADMIN_URL and DATABASE_URL");
  migrate(DATABASE_ADMIN_URL, DATABASE_URL).then(() => console.log("Database is up to date"));
}
