import { redirect } from "next/navigation";
import { signedIn } from "@/server/auth";
import { isOwner } from "@/server/context";
import { pageLink } from "@/ui/listing";

/** Where everyone lands: the owner on Reports, a worker on Sales. Sales lived here once, so an old link with a search or a day still opens it. */
export default async function Page({ searchParams }: PageProps<"/">) {
  const p = await searchParams, who = await signedIn();
  const old = Object.fromEntries(["q", "day", "type", "page"].flatMap((k) => (typeof p[k] === "string" && p[k] ? [[k, p[k] as string]] : [])));
  redirect(Object.keys(old).length ? pageLink("/sales", old) : isOwner(who) ? "/reports" : "/sales");
}
