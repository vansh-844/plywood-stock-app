import Link from "next/link";
import { readAsAdmin } from "@/server/auth";
import { Avatar, Icon } from "@/ui/icons";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const name = await readAsAdmin(async ({ admin }) => admin.name);
  return (
    <>
      <header className="flex items-center gap-3 bg-ink px-[var(--side)] py-3 text-white md:px-7 md:py-3.5">
        <span aria-hidden className="flex size-[38px] shrink-0 items-center justify-center rounded-xl bg-white text-ink"><Icon name="shop" size={22} /></span>
        <Link href="/admin" className="flex min-h-11 flex-1 items-center text-[17.5px] font-bold">Super admin</Link>
        <Link href="/admin/me" className="flex min-h-11 items-center gap-2.5 font-semibold"><span className="max-w-40 truncate max-md:sr-only">{name}</span><Avatar name={name} size={40} className="bg-white/15 text-white" /></Link>
      </header>
      <main className="mx-auto flex w-full max-w-[760px] flex-col gap-[18px] px-[var(--side)] pt-[18px] pb-12 [--menu:0px] md:px-6 md:pt-8 max-md:[&_[data-top]]:p-0">{children}</main>
    </>
  );
}
