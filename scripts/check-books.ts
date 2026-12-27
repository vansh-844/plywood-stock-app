/**
 * Adds up every bill, balance and stock count from its history and compares. Changes nothing.
 *   npm run books
 * Ends with an error if anything does not match, so a nightly job can send an alert.
 */
import pg from "pg";
import { pgConfig } from "@/lib/pg-config";
import { checkBooks } from "@/server/books";
import { Tx } from "@/server/db";

async function main() {
  if (!process.env.DATABASE_ADMIN_URL) throw new Error("Set DATABASE_ADMIN_URL");
  const db = new pg.Client(pgConfig(process.env.DATABASE_ADMIN_URL));
  await db.connect();
  const wrong = await checkBooks(new Tx(db as never)).finally(() => db.end());
  if (wrong.length) {
    console.error(JSON.stringify({ severity: "ERROR", message: "The books do not match", wrong }));
    process.exitCode = 1;
  } else console.log("The books match");
}
main();
