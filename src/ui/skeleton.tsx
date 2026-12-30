import type { ReactNode } from "react";
import { Head } from "./bits";
import { Icon } from "./icons";

/**
 * What a page shows while its data is on the way: the page itself, with grey shapes where the data will be.
 * Words that are known already are shown as they are. Shapes sit in the same classes as the real thing, so nothing moves when it arrives.
 * `now`: something stood here already, so there is no wait before the shapes show and nothing more to read out.
 */
export const Bones = ({ children, className, now }: { children: ReactNode; className?: string; now?: boolean }) => (
  <div className={`page bones ${now ? "bones-now" : ""} ${className ?? ""}`}>
    {!now && <p role="status" className="sr-only">Opening</p>}
    <div aria-hidden className="page">{children}</div>
  </div>
);

/** One word or number that is not known yet. Takes the height of the text around it. */
export const Bone = ({ w, className }: { w: number | string; className?: string }) => <span className={`bone ${className ?? ""}`} style={{ width: w }} />;
/** A box, tile or button that is not known yet. */
export const Block = ({ className }: { className: string }) => <span className={`bone-block ${className}`} />;

const NAMES = [58, 42, 66, 49, 37, 61, 45, 54], SUBS = [72, 60, 48, 78, 64, 52, 74, 57];
/** The rows of a list. `tag` is a small label under the amount, `label` one under the name, `end` is something else on the right. */
export const RowBones = ({ n = 8, pic = true, sub = true, amount = true, tag, label, end }: { n?: number; pic?: boolean; sub?: boolean; amount?: boolean; tag?: boolean; label?: boolean; end?: ReactNode }) => (
  <div className="list">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="row">
        {pic && <Block className="size-[42px] shrink-0 rounded-xl" />}
        <span className="min-w-0 flex-1"><span className="name"><Bone w={`${NAMES[i % 8]}%`} className="max-w-[220px]" /></span>{sub && <span className="hint mt-0.5 block"><Bone w={`${SUBS[i % 8]}%`} className="max-w-[320px]" /></span>}{label && <Block className="mt-1.5 h-6 w-14 rounded-[7px]" />}</span>
        {amount && <span className="text-right"><span className="num amount block"><Bone w={i % 3 ? 62 : 76} /></span>{tag && <Block className="mt-1 h-6 w-16 rounded-[7px]" />}</span>}
        {end}
      </div>
    ))}
  </div>
);

/** The search box on top of a list, before it can be typed in. */
export const SearchBones = ({ label, date, button }: { label: string; date?: boolean; button?: string }) => (
  <div className="flex flex-wrap items-end gap-2.5">
    <span className={`relative flex min-w-0 flex-1 items-center rounded-2xl bg-soft pr-4 pl-[52px] text-[18px] font-medium text-muted min-h-[58px] ${date ? "max-md:min-w-full" : ""}`}><span className="absolute left-[18px] text-ink"><Icon name="search" size={22} weight={2.2} /></span><span className="truncate">{label}</span></span>
    {date && <span className="min-h-[52px] rounded-xl bg-soft max-md:flex-1 md:min-h-[58px] md:w-48" />}
    {button && <span className={`btn ${date ? "min-h-[52px] md:min-h-[58px]" : "min-h-[58px] shrink-0"}`}>{button}</span>}
  </div>
);

/** The small line of figures under the heading of a day. */
export const FiguresBones = () => <p aria-hidden className="bones bones-now hint mt-0.5 text-[15px]"><Bone w={160} /></p>;

/** A grey block with a small line and one large number. */
export const FigureBones = ({ label, sub, children }: { label?: string; sub?: boolean; children?: ReactNode }) => (
  <div className="panel">
    <p className="text-[15px] font-medium text-muted">{label ?? <Bone w={96} />}</p>
    <p className="huge"><Bone w={190} /></p>
    {sub && <p className="hint mt-1"><Bone w={170} /></p>}
    {children}
  </div>
);

export const TileBones = ({ labels }: { labels: string[] }) => (
  <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-3">
    {labels.map((l, i) => (
      <div key={l} className="panel">
        <span className="block text-[15px] font-medium text-muted">{l}</span>
        <span className="mt-1 block text-[26px] leading-tight font-bold"><Bone w={i % 2 ? 84 : 108} /></span>
        <span className="hint mt-0.5 block"><Bone w={i % 2 ? 72 : 54} /></span>
      </div>
    ))}
  </div>
);

type FieldBone = string | { label: string; hint?: string; tall?: boolean; className?: string };
/** Boxes to type in, with their real names and the words under them. */
export const FieldBones = ({ fields, className }: { fields: FieldBone[]; className?: string }) => (
  <div className={`grid items-start gap-4 ${className ?? ""}`}>
    {fields.map((f) => (typeof f === "string" ? { label: f } : f) as Exclude<FieldBone, string>).map((f) => (
      <div key={f.label} className={f.className}><span className="label">{f.label}</span><Block className={`w-full rounded-xl bg-soft! ${f.tall ? "h-[74px]" : "h-[52px]"}`} />{f.hint && <span className="hint mt-1.5 block">{f.hint}</span>}</div>
    ))}
  </div>
);

/** The main button of a page with something to fill in. It has its place and its word, but cannot be pressed yet. */
export const BarBones = ({ label }: { label: string }) => <div className="bar"><span className="btn btn-main bg-soft2! text-muted!">{label}</span></div>;
/** Two choices, with their words. */
export const ChoiceBones = ({ title, items }: { title: string; items: string[] }) => (
  <div><p className="mb-2 text-[17px] font-bold">{title}</p><div className="grid grid-cols-2 gap-2">{items.map((t) => <span key={t} className="opt text-muted">{t}</span>)}</div></div>
);

export const TotalBones = ({ rows = ["Items", "GST"] }: { rows?: string[] }) => (
  <div className="panel totals">
    {rows.map((r, i) => [<span key={r}>{r}</span>, <span key={`${r}n`} className="text-right"><Bone w={i % 2 ? 58 : 74} /></span>])}
    <span className="sum mr-[-16px] text-[19px]">Total</span><span className="sum justify-end text-[28px] leading-[1.1]"><Bone w={118} /></span>
  </div>
);

/** A button in the title of a page. */
export const ButtonBones = ({ className }: { className?: string }) => <span aria-hidden className={`btn bones pointer-events-none w-32 ${className ?? ""}`} />;

/** The title of a page before its data is here. The way back and links that are known already work. `name`: a name or number is still to come. */
export const TitleBones = ({ title, name, sub = true, back, buttons = 0, children }: { title?: string; name?: boolean; sub?: boolean; back?: string; buttons?: number; children?: ReactNode }) => (
  <Head back={back} title={<>{title ?? <span className="sr-only">Opening</span>}{(name || !title) && <span aria-hidden className="bones">{title && " "}<Bone w={title ? 110 : 210} /></span>}</>} sub={sub && <span aria-hidden className="bones block"><Bone w={150} /></span>}>
    {children ?? (buttons > 0 ? Array.from({ length: buttons }, (_, i) => <ButtonBones key={i} />) : undefined)}
  </Head>
);
