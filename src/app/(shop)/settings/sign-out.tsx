"use client";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

export function SignOut() {
  const { busy, error, run } = useCall();
  const signOut = () => run(async () => {
    await call("signOut", {});
    // A full load, so nothing from this person stays on the screen
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.assign("/sign-in");
  });
  return <><Problem error={error} /><button type="button" className="btn w-full" disabled={busy} onClick={signOut}>Sign out, or change person</button></>;
}
