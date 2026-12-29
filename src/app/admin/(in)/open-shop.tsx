"use client";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

/** Goes into a shop with the owner's rights. */
export function OpenShop({ id, name, to = "/", look = "btn btn-small", children = "Open" }: { id: string; name: string; to?: string; look?: string; children?: string }) {
  const { busy, error, run } = useCall();
  return (
    <>
      <button type="button" className={look} aria-label={children === "Open" ? `Open ${name}` : undefined} disabled={busy}
        // A full load, so nothing from the last shop stays on the screen
        onClick={() => run(async () => (await call("openShop", { shopId: id }), location.assign(to)))}>{busy ? "Opening" : children}</button>
      <Problem error={error} />
    </>
  );
}
