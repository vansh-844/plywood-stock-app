import { existsSync, globSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

it("every page people work on has a skeleton to show while its data is on the way", () => {
  const pages = ["src/app/(shop)", "src/app/admin/(in)"].flatMap((d) => globSync("**/page.tsx", { cwd: d }).map((p) => join(d, dirname(p))));
  expect(pages.length).toBeGreaterThan(25);
  expect(pages.filter((d) => !existsSync(join(d, "loading.tsx")))).toEqual([]);
});
