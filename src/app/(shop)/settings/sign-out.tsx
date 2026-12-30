"use client";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Icon } from "@/ui/icons";

export function SignOut({ to = "/sign-in" }: { to?: string }) {
  const { busy, error, run } = useCall();
  const signOut = () => run(async () => {
    await call("signOut", {});
    // A full load, so nothing from this person stays on the screen
    location.assign(to);
  });
  return <><Problem error={error} /><button type="button" className="btn btn-big w-full" disabled={busy} onClick={signOut}><Icon name="out" />Sign out, or change person</button></>;
}
