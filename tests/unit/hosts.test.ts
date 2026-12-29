import { describe, expect, it } from "vitest";
import { elsewhere, publicHost, sideOf } from "@/lib/hosts";

const names = { SHOP_HOST: "portal.example.org", ADMIN_HOST: "super.example.org" };
const go = (host: string, path: string, n: object = names) => elsewhere(sideOf(host, n), path, n);

describe("two addresses", () => {
  it("changes nothing until both names are set", () => {
    for (const n of [{}, { SHOP_HOST: names.SHOP_HOST }, { ADMIN_HOST: names.ADMIN_HOST }, { SHOP_HOST: "", ADMIN_HOST: "" }])
      for (const path of ["/", "/sign-in", "/admin", "/admin/sign-in"]) expect(go("old.example.com", path, n)).toBeNull();
  });
  it("has no super admin pages at the shops' address", () => {
    expect(go("portal.example.org", "/admin")).toBe("missing");
    expect(go("portal.example.org", "/admin/sign-in")).toBe("missing");
    expect(go("portal.example.org", "/administrators")).toBeNull();
    expect(go("portal.example.org", "/sign-in")).toBeNull();
  });
  it("keeps a shop's pages at the super admin's address, but not the shops' sign-in", () => {
    expect(go("super.example.org", "/customers")).toBeNull();
    expect(go("super.example.org", "/sign-in")).toEqual({ path: "/admin/sign-in" });
  });
  it("sends any other address to the right one", () => {
    expect(go("old.example.com", "/bills/1")).toEqual({ host: names.SHOP_HOST, path: "/bills/1" });
    expect(go("old.example.com", "/admin")).toEqual({ host: names.ADMIN_HOST, path: "/admin" });
  });
  it("reads the name the visitor sees", () => {
    expect(publicHost(new Headers({ host: "old.example.com", "x-forwarded-host": "Portal.example.org" }))).toBe("portal.example.org");
    expect(publicHost(new Headers({ host: "old.example.com" }))).toBe("old.example.com");
  });
});
