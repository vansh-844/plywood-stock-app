import "server-only";
import type { Tx } from "./db";
import { hashSecret } from "./secrets";

/** Opens a new business with its first owner. Run by scripts/create-business.ts with the admin account. */
export async function createBusiness(tx: Tx, b: { name: string; stateCode: string; ownerName: string; phone: string; password: string; pin: string }) {
  const businessId = await tx.insert("businesses", { name: b.name, state_code: b.stateCode });
  const ownerId = await tx.insert("users", {
    business_id: businessId, name: b.ownerName, role: "owner", phone: b.phone, password_hash: await hashSecret(b.password), pin_hash: await hashSecret(b.pin),
  });
  return { businessId, ownerId };
}
