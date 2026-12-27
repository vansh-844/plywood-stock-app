import { execFileSync } from "node:child_process";

/** After everything the browser did, every balance, count and number must still add up. */
export default function teardown() {
  execFileSync("npx", ["tsx", "--conditions=react-server", "scripts/check-books.ts"], { env: { ...process.env, DATABASE_ADMIN_URL: process.env.E2E_ADMIN_URL }, stdio: "inherit" });
}
