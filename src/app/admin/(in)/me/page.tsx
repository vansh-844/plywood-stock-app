import type { Metadata } from "next";
import { SignOut } from "@/app/(shop)/settings/sign-out";
import { phoneText } from "@/lib/labels";
import { readAsAdmin } from "@/server/auth";
import { Head } from "@/ui/bits";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "My password" };

export default async function Page() {
  const me = await readAsAdmin(async ({ admin }) => ({ name: admin.name, phone: phoneText(admin.phone) }));
  return <><Head title={me.name} sub={`Super admin, ${me.phone}`} back="/admin" /><PasswordForm /><SignOut to="/admin/sign-in" /></>;
}
