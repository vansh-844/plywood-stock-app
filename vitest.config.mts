import { defineConfig } from "vitest/config";
import path from "node:path";

const alias = { "@": path.resolve("src"), "server-only": path.resolve("tests/empty.ts") };
export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      // Uses a throwaway database of its own. See tests/db/setup.ts.
      { resolve: { alias }, test: { name: "db", include: ["tests/db/**/*.test.ts"], globalSetup: "tests/db/setup.ts", testTimeout: 20_000 } },
    ],
  },
});
