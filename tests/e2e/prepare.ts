/** Makes the database for the browser tests: one demo shop per test, so tests can run side by side. */
import pg from "pg";
import { migrate } from "../../scripts/migrate";
import { seed } from "../../scripts/seed";
import { closePool } from "@/server/db";

const url = process.env.DATABASE_ADMIN_URL!, name = new URL(url).pathname.slice(1);
if (name !== "shop_e2e") throw new Error("This drops the database, so it only runs on shop_e2e");

async function main() {
  const root = new URL(url);
  root.pathname = "/postgres";
  const db = new pg.Client({ connectionString: root.href });
  await db.connect();
  await db.query("drop database if exists shop_e2e with (force)");
  await db.query("create database shop_e2e");
  await db.end();
  await migrate(url, process.env.DATABASE_URL!, () => {});
  await Promise.all(Array.from({ length: 35 }, (_, i) => seed(url, String(9_000_000_001 + i))));
  await closePool();
}
main();
