import "server-only";
import type { Tx } from "./db";
import { hashSecret } from "./secrets";

/** Adds a super admin, or gives the one with this phone number a new password and name. Needs the admin account. */
export async function saveAdmin(tx: Tx, a: { name: string; phone: string; password: string }) {
  const { id } = await tx.one<{ id: string }>(
    `insert into admins (name, phone, password_hash) values ($1, $2, $3)
     on conflict (phone) do update set name = excluded.name, password_hash = excluded.password_hash, failed_tries = 0, locked_until = null returning id`, [a.name, a.phone, await hashSecret(a.password)]);
  await tx.many("update admin_sessions set ended_at = now() where admin_id = $1 and ended_at is null", [id]);
  return id;
}

/** Opens a new business with its first owner. Run by scripts/owner.ts with the admin account. The super admin uses admin_create_shop instead. */
export async function createBusiness(tx: Tx, b: { name: string; stateCode: string; ownerName: string; phone: string; password: string; pin: string }) {
  const businessId = await tx.insert("businesses", { name: b.name, state_code: b.stateCode });
  const ownerId = await tx.insert("users", {
    business_id: businessId, name: b.ownerName, role: "owner", phone: b.phone, password_hash: await hashSecret(b.password), pin_hash: await hashSecret(b.pin),
  });
  return { businessId, ownerId };
}
