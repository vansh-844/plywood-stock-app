import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { CallError } from "./call";
import { Icon, Pic, type IconName } from "./icons";

/** Page title, with a way back and the page's own links on the right. */
export function Head({ title, sub, back, onBack, children }: { title: ReactNode; sub?: ReactNode; back?: string; onBack?: () => void; children?: ReactNode }) {
  const arrow = <Icon name="back" size={21} weight={2.1} />, isBack = !!back || !!onBack;
  return (
    <header data-back={isBack || undefined} className="flex flex-wrap items-center gap-3">
      <div data-top={isBack ? undefined : true} className="flex min-w-0 flex-[1_1_280px] items-center gap-3 md:gap-3.5">
        {back && <Link href={back} aria-label="Back" className="icon-btn">{arrow}</Link>}
        {onBack && <button type="button" onClick={onBack} aria-label="Back" className="icon-btn">{arrow}</button>}
        <div className="min-w-0 flex-1">
          <h1 className="break-words">{title}</h1>
          {sub && <p className="hint mt-0.5 md:mt-1">{sub}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 max-md:w-full md:gap-2.5 max-md:[&>.btn]:flex-auto max-md:[&>.btn]:px-3 max-md:[&>.btn]:whitespace-nowrap">{children}</div>}
    </header>
  );
}

/** A part of a page, with something on the right if needed. */
export const H2 = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="flex min-h-11 items-center justify-between gap-3"><h2>{children}</h2>{right}</div>
);

const NOTE = { warn: "alert", good: "check", plain: "clock" } as const;
/** A message with its picture: orange to fix or take care, green when done, grey for a fact. */
export const Note = ({ kind = "warn", icon, role, className, children }: { kind?: keyof typeof NOTE; icon?: IconName; role?: "alert" | "status"; className?: string; children: ReactNode }) => (
  <div role={role} className={`note note-${kind} ${className ?? ""}`}><Icon name={icon ?? NOTE[kind]} size={21} /><div className="min-w-0 flex-1">{children}</div></div>
);

export function Problem({ error, children }: { error?: CallError | null; children?: ReactNode }) {
  if (!error && !children) return null;
  return (
    <Note role="alert">
      {error?.message ?? children}
      {error?.code === "signin" && <> <Link className="underline" href="/sign-in">Sign in</Link></>}
    </Note>
  );
}

/** A list with nothing in it. Buttons go under the words when there is something to do. */
export const Empty = ({ icon, children, actions }: { icon: IconName; children: ReactNode; actions?: ReactNode }) => (
  <div className="flex flex-col items-center gap-3 px-3 py-10 text-center md:py-14">
    <Pic name={icon} size={72} />
    <p className="max-w-md text-xl font-bold">{children}</p>
    {actions && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
  </div>
);

export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className ?? ""}`}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="bad mt-1.5">{error}</span> : hint && <span className="hint mt-1.5 block">{hint}</span>}
    </label>
  );
}

/** The words of a row: a name, a grey second line, an orange third one, and small labels. */
export const Words = ({ name, sub, bad, tags, className }: { name: ReactNode; sub?: ReactNode; bad?: ReactNode; tags?: ReactNode; className?: string }) => (
  <span className={`min-w-0 flex-1 ${className ?? ""}`}>
    <span className="name break-words">{name}</span>
    {sub && <span className="hint mt-0.5 block">{sub}</span>}
    {bad && <span className="bad mt-0.5">{bad}</span>}
    {tags && <span className="mt-1.5 flex flex-wrap gap-1.5">{tags}</span>}
  </span>
);

/** What the owner said about a held bill. */
export const Answer = ({ approval }: { approval: string | null }) =>
  approval === "waiting" ? <span className="tag">Waiting for the owner</span> : approval === "allowed" ? <span className="tag tag-good">Owner said yes</span> : approval === "refused" ? <span className="tag tag-warn">Owner said no</span> : null;

/** Retail or wholesale. Bills from before this was asked have neither. */
export const SaleTag = ({ type }: { type: "retail" | "wholesale" | null }) => type && <span className="tag capitalize">{type}</span>;

export function Tile({ label, value, note, href }: { label: string; value: string; note?: ReactNode; href?: string }) {
  const inside = (<>
    <span className="flex items-center justify-between gap-2 text-[15px] font-medium text-muted">{label}{href && <Icon name="next" size={18} weight={2.2} />}</span>
    <span className={`mt-1 block font-bold tracking-tight tabular-nums ${value.length > 11 ? "text-[19px] leading-8 md:text-[26px]" : "text-[26px] leading-tight"}`}>{value}</span>
    {note && <span className="hint mt-0.5 block">{note}</span>}
  </>);
  return href ? <Link href={href} className="panel block hover:bg-soft2">{inside}</Link> : <div className="panel">{inside}</div>;
}

/** Opens to show more. Looks like a box with an arrow. */
export const More = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details className="more" open={open || undefined}><summary>{title}<Icon name="down" size={19} weight={2.2} /></summary><div className="space-y-4">{children}</div></details>
);

/** The large box on top of a list. The words in it say what to look for. */
export const SearchBox = ({ label, ...p }: ComponentProps<"input"> & { label: string }) => (
  <span className="relative block w-full min-w-0">
    <input type="search" aria-label={label} placeholder={label} {...p} className="field search" />
    <span className="pointer-events-none absolute inset-y-0 left-[18px] flex items-center"><Icon name="search" size={22} weight={2.2} /></span>
  </span>
);

/** The screen after a save: a picture, what was saved, and the one amount that matters. */
export const Finish = ({ icon = "check", title, amount, sub, children }: { icon?: IconName; title: string; amount?: string; sub?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto flex w-full max-w-[440px] flex-col gap-4 pt-5 md:pt-9" role="status">
    <span aria-hidden className={`flex size-16 items-center justify-center rounded-[22px] ${icon === "check" ? "bg-good text-good-ink" : "bg-soft"}`}><Icon name={icon} size={36} weight={icon === "check" ? 2.6 : 2.2} /></span>
    <h1 className="text-[30px]">{title}</h1>
    {amount && <div><span className="block text-[52px] leading-[1.05] font-bold tracking-[-0.04em] tabular-nums">{amount}</span>{sub && <span className="text-[16.5px] text-muted">{sub}</span>}</div>}
    {children}
  </div>
);
