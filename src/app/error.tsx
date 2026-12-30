"use client";
import { Pic } from "@/ui/icons";

export default function PageError() {
  return (
    <main className="mx-auto flex min-h-[80dvh] w-full max-w-[440px] flex-col justify-center gap-4 p-6">
      <Pic name="alert" size={72} /><h1 className="text-[29px]">This page could not open</h1><p className="text-[17px]">Check the internet and try again. Everything that was saved is safe.</p>
      <button type="button" className="btn btn-main min-h-[60px] w-full" onClick={() => location.reload()}>Try again</button>
    </main>
  );
}
