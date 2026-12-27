/** Search the way people talk: "18 ply", "waterproof 12", "kabza". Every word must start a word of the item. */
const SAME: Record<string, string[]> = {
  waterproof: ["bwp"], marine: ["bwp"], boiling: ["bwp"], commercial: ["mr"], plywood: ["ply"], darwaza: ["door"], darwaja: ["door"],
  mica: ["laminate"], sunmica: ["laminate"], kabza: ["hinge"], kabja: ["hinge"], tala: ["lock"], keel: ["nail"], gond: ["glue"], fevicol: ["glue", "adhesive"],
  pench: ["screw"], handel: ["handle"], board: ["blockboard"],
};
const clean = (s: string) => s.toLowerCase().replace(/(\d)\s*mm\b/g, "$1").replace(/[×*]/g, "x");
const wordsOf = (s: string) => clean(s).split(/[\s,()/]+/).filter(Boolean);

export function matches(query: string, text: string): boolean {
  const have = wordsOf(text);
  return wordsOf(query).every((q) => [q, ...(SAME[q] ?? [])].some((w) => have.some((h) => h.startsWith(w))));
}

export function find<T>(query: string, items: T[], text: (t: T) => string, max = 8): T[] {
  if (!query.trim()) return [];
  const out: T[] = [];
  for (const i of items) if (matches(query, text(i)) && out.push(i) >= max) break;
  return out;
}

/** People are found by any word of the name, or by digits of the phone number. */
export function findPeople<T extends { name: string; phone: string }>(query: string, people: T[], max = 6): T[] {
  const digits = query.replace(/\D/g, "");
  return people
    .filter((p) => (query.trim() && matches(query, p.name)) || (digits.length >= 3 && p.phone.replace(/\D/g, "").includes(digits)))
    .slice(0, max);
}
