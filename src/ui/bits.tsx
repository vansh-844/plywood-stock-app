import Link from "next/link";
import type { ReactNode } from "react";
import type { CallError } from "./call";

/** Page title, with a way back and the page's own links on the right. */
export function Head({ title, sub, back, children }: { title: ReactNode; sub?: ReactNode; back?: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
      <div className="flex min-w-0 flex-auto items-center gap-3">
      {back && <Link href={back} aria-label="Back" className="-ml-2 grid size-11 shrink-0 place-items-center rounded-lg text-2xl text-blue hover:bg-blue-light">←</Link>}
      <div className="min-w-0 flex-1">
        <h1 className="break-words">{title}</h1>
        {sub && <p className="hint">{sub}</p>}
      </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Problem({ error, children }: { error?: CallError | null; children?: ReactNode }) {
  if (!error && !children) return null;
  return (
    <div role="alert" className="warn">
      {error?.message ?? children}
      {error?.code === "signin" && <> <Link className="underline" href="/sign-in">Sign in</Link></>}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="card text-muted">{children}</p>;

export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[15px] font-medium text-orange">{error}</span> : hint && <span className="hint mt-1 block">{hint}</span>}
    </label>
  );
}

export function Tile({ label, value, note, href }: { label: string; value: string; note?: ReactNode; href?: string }) {
  const inside = (<><span className="hint block">{label}</span><span className="block text-2xl font-semibold tabular-nums">{value}</span>{note && <span className="hint block">{note}</span>}</>);
  return href ? <Link href={href} className="card block hover:bg-page">{inside}</Link> : <div className="card">{inside}</div>;
}
