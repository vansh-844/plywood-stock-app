/**
 * Adds the super admin, opens a new shop, or sets a new password for an owner who forgot theirs. Uses the database's admin account.
 *   npm run owner -- admin --name "My name" --phone 98XXXXXXXX     (the same phone again: a new password)
 *   npm run owner -- create --shop "My Ply Shop" --state 07 --name "Owner" --phone 98XXXXXXXX
 *   npm run owner -- password --phone 98XXXXXXXX
 * Asks for the password and PIN, so they never land in the shell history.
 * `ops/cloud.sh admin`, `owner` and `password` run this in the cloud, where nobody can type: OWNER_INPUT then holds the seven answers, one per line.
 */
import readline from "node:readline/promises";
import { parseArgs } from "node:util";
import pg from "pg";
import { pgConfig } from "@/lib/pg-config";
import { STATES } from "@/lib/gst";
import { Tx } from "@/server/db";
import * as f from "@/server/inputs";
import { hashSecret } from "@/server/secrets";
import { createBusiness, saveAdmin } from "@/server/setup";

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { shop: { type: "string" }, state: { type: "string" }, name: { type: "string" }, phone: { type: "string" } } });
  const given = process.env.OWNER_INPUT?.split("\n");
  const what = given ? given[0] : positionals[0];
  const v = given ? { shop: given[1], state: given[2], name: given[3], phone: given[4] } : values;
  if (!process.env.DATABASE_ADMIN_URL) throw new Error("Set DATABASE_ADMIN_URL");
  const phone = f.phone.parse(v.phone ?? "");
  if (!phone) throw new Error("--phone is needed");
  if (what !== "create" && what !== "password" && what !== "admin") throw new Error("Use admin, create or password");
  if (what === "admin" && !v.name?.trim()) throw new Error("--name is needed");
  if (what === "create" && (!v.shop || !v.name || !STATES[v.state ?? ""])) throw new Error("--shop, --name and --state (two digits, like 07) are needed");

  const ask = given ? null : readline.createInterface({ input: process.stdin, output: process.stderr });
  const password = (what === "admin" ? f.adminPassword : f.password).parse(given ? given[5] : await ask!.question(`New password, at least ${what === "admin" ? 12 : 8} letters or digits: `));
  const pin = what === "create" ? f.pin.parse(given ? given[6] : await ask!.question("PIN, 4 to 6 digits: ")) : "";
  ask?.close();

  const db = new pg.Client(pgConfig(process.env.DATABASE_ADMIN_URL));
  await db.connect();
  try {
    if (what === "admin") {
      await db.query("begin");
      await saveAdmin(new Tx(db as never), { name: v.name!.trim(), phone, password });
      await db.query("commit");
      console.log("The super admin is ready");
    } else if (what === "create") {
      await db.query("begin");
      await createBusiness(new Tx(db as never), { name: v.shop!, stateCode: v.state!, ownerName: v.name!, phone, password, pin });
      await db.query("commit");
      console.log(`${v.shop} is ready. ${v.name} signs in with ${phone}`);
    } else {
      const r = await db.query("update users set password_hash = $2, failed_tries = 0, locked_until = null where phone = $1 and role = 'owner' returning id, name", [phone, await hashSecret(password)]);
      if (!r.rowCount) throw new Error("No owner has this phone number");
      await db.query("update sessions set ended_at = now() where user_id = $1 and ended_at is null", [r.rows[0].id]);
      console.log(`New password set for ${r.rows[0].name}`);
    }
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.issues?.[0]?.message ?? e.message);
  process.exitCode = 1;
});
