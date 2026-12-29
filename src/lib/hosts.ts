/**
 * The app can have two addresses: SHOP_HOST for owners and workers, ADMIN_HOST for the super admin.
 * Until both are set, every address shows everything, as on a computer used for work on the code.
 *
 * This only chooses which pages an address shows. It protects nothing: anyone can send any host name.
 * What protects the data is the sign-in, which each page and each action checks by itself.
 */
export type Side = "both" | "shop" | "admin" | "old";
type Names = { SHOP_HOST?: string; ADMIN_HOST?: string };

/** The name in the visitor's address bar. The Cloudflare script in front passes it as x-forwarded-host. */
export const publicHost = (h: Headers) => (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();

/** "old" is any other address, such as the one Google gives, once the two names are in use. */
export function sideOf(host: string, { SHOP_HOST, ADMIN_HOST }: Names): Side {
  if (!SHOP_HOST || !ADMIN_HOST) return "both";
  return host === SHOP_HOST ? "shop" : host === ADMIN_HOST ? "admin" : "old";
}

const isAdminPage = (path: string) => path === "/admin" || path.startsWith("/admin/");

/** Where a page visit should go instead: another address or path, "missing", or null to show the page. */
export function elsewhere(side: Side, path: string, { SHOP_HOST, ADMIN_HOST }: Names): { host?: string; path: string } | "missing" | null {
  if (side === "old") return { host: isAdminPage(path) ? ADMIN_HOST : SHOP_HOST, path };
  if (side === "shop" && isAdminPage(path)) return "missing";
  // The shop's other pages stay: the super admin opens a shop here, and their sign-in is only known to this address
  if (side === "admin" && path === "/sign-in") return { path: "/admin/sign-in" };
  return null;
}
