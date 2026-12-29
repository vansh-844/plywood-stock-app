import Link from "next/link";
import { readAsAdmin } from "@/server/auth";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const name = await readAsAdmin(async ({ admin }) => admin.name);
  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-4 px-4 md:h-16">
          <span className="flex-1 font-semibold">Super admin</span>
          <Link href="/admin/me" className="link max-w-40 no-underline"><span className="truncate">{name}</span></Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-3 pb-12 md:pt-5">{children}</main>
    </>
  );
}
