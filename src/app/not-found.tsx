import Link from "next/link";
import { Pic } from "@/ui/icons";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[80dvh] w-full max-w-[440px] flex-col justify-center gap-4 p-6">
      <Pic name="search" size={72} /><h1 className="text-[29px]">This page is not here</h1><p className="text-[17px]">The link may be old, or it belongs to another shop.</p>
      <Link className="btn btn-main min-h-[60px] w-full" href="/sales">Go to Sales</Link>
    </main>
  );
}
