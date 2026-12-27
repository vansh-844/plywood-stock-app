import pg from "pg";
import { migrate } from "../../scripts/migrate";

/** A throwaway database per run. TEST_ADMIN_URL can point at any PostgreSQL 15 or newer. */
const ADMIN = process.env.TEST_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";

export default async function setup() {
  const name = `shop_test_${process.pid}`;
  const root = new pg.Client({ connectionString: ADMIN });
  await root.connect();
  await root.query(`create database ${name}`);
  const admin = new URL(ADMIN);
  admin.pathname = `/${name}`;
  const app = new URL(admin);
  app.username = "shop_app";
  app.password = "dev-only";
  await migrate(admin.href, app.href, () => {});
  process.env.DATABASE_ADMIN_URL = admin.href;
  process.env.DATABASE_URL = app.href;
  process.env.DATABASE_POOL = "20";
  return async () => {
    await root.query(`drop database ${name} with (force)`);
    await root.end();
  };
}
