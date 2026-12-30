"use client";
import { usePathname } from "next/navigation";
import { TitleBones } from "./skeleton";

/** The title of a page that belongs to one party, bill or item, while it opens. Back goes to that party, bill or item. */
export function UpTitle({ title, sub = false }: { title: string; sub?: boolean }) {
  const path = usePathname();
  return <TitleBones title={title} sub={sub} back={path.slice(0, path.lastIndexOf("/")) || "/"} />;
}
