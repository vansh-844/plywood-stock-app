import type { ReactNode } from "react";
import { Icon, Mark } from "./icons";

/** Where people sign in. The name stands on green, or on black for the super admin: on top on a phone, on the left on a laptop. */
export const Front = ({ name, admin, children }: { name: string; admin?: boolean; children: ReactNode }) => (
  <div className={`flex min-h-dvh flex-col md:flex-row ${admin ? "bg-ink" : "bg-pine"}`}>
    <header className="flex items-center gap-3.5 px-[22px] pt-[30px] pb-[26px] text-white md:w-[42%] md:flex-col md:items-start md:justify-between md:p-11">
      {admin ? <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-[18px] bg-white text-ink"><Icon name="shop" size={32} weight={1.9} /></span>
        : <><span className="md:hidden"><Mark size={52} /></span><span className="max-md:hidden"><Mark size={64} /></span></>}
      <p className={`min-w-0 text-[23px] leading-tight font-bold tracking-[-0.02em] break-words md:max-w-[420px] md:text-[52px] md:leading-[1.05] md:tracking-[-0.04em] ${admin ? "max-md:hidden" : ""}`}>{name}</p>
    </header>
    <main className="flex flex-1 flex-col rounded-t-[28px] bg-white px-5 pt-[26px] pb-[22px] md:items-center md:justify-center md:rounded-none md:px-6 md:py-11">
      <div className="flex w-full flex-1 flex-col gap-4 md:max-w-[420px] md:flex-none md:gap-[18px]">{children}</div>
    </main>
  </div>
);
