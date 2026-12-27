import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 32768, R = 8, P = 1;
const derive = (secret: string, salt: Buffer, n: number, r: number, p: number) =>
  new Promise<Buffer>((ok, no) => scrypt(secret, salt, 32, { N: n, r, p, maxmem: 128 * n * r * 2 }, (e, k) => (e ? no(e) : ok(k))));

/** For passwords and PINs. */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  return ["scrypt", N, R, P, salt.toString("base64"), (await derive(secret, salt, N, R, P)).toString("base64")].join("$");
}
export async function checkSecret(secret: string, stored: string | null): Promise<boolean> {
  // Takes the same time when there is nothing stored, so a wrong phone number looks like a wrong password
  const [, n, r, p, salt, key] = (stored ?? `scrypt$${N}$${R}$${P}$AAAAAAAAAAAAAAAAAAAAAA==$AAAA`).split("$");
  const got = await derive(secret, Buffer.from(salt, "base64"), +n, +r, +p);
  const want = Buffer.from(key, "base64");
  return got.length === want.length && timingSafeEqual(got, want);
}

/** For long random values, where a plain hash is enough. */
export const newToken = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** 8 letters and digits without look-alikes, such as K7MP-2XQ9. */
export function newCode(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const c = [...randomBytes(8)].map((b) => abc[b % 32]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
