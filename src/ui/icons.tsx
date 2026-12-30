/** Line pictures, 24 by 24. Always next to words, or on a button that has an aria-label. */
const PATH = {
  bill: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  customers: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6",
  payments: "M3 6h18v12H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 9v.01M18 15v.01",
  stock: "M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4",
  today: "M5 20V11M12 20V4M19 20v-6",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  back: "M19 12H5M11 6l-6 6 6 6",
  next: "M9 6l6 6-6 6",
  down: "M6 9l6 6 6-6",
  x: "M6 6l12 12M18 6L6 18",
  print: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z",
  send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  del: "M9 6h11v12H9l-6-6zM12.5 9.5l5 5M17.5 9.5l-5 5",
  cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  down2: "M12 4v11M7 11l5 5 5-5M5 20h14",
  up2: "M12 16V5M7 9l5-5 5 5M5 20h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 4l9 16H3zM12 10v4M12 17v.01",
  shop: "M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  device: "M8 3h8v18H8zM11 18h2",
  laptop: "M5 5h14v10H5zM2 19h20",
  truck: "M2 6h12v10H2zM14 10h4l4 3v3h-8M6.5 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM17.5 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2",
  file: "M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6",
  pause: "M9 6v12M15 6v12",
  ret: "M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10",
  out: "M14 4h6v16h-6M4 12h11M11 8l4 4-4 4",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z",
  power: "M12 3v9M6.5 7a8 8 0 1 0 11 0",
  sheet: "M3 15L14 4l7 4-11 11zM3 15v2.5l7 4L21 10.5V8",
  door: "M6 3h12v18H6zM15 12v.01M3 21h18",
  piece: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  kg: "M5 20l2-12h10l2 12zM12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  tub: "M5 8h14l-1.5 12h-11zM4 5h16v3H4z",
};
export type IconName = keyof typeof PATH;

export const Icon = ({ name, size = 20, weight = 2, className }: { name: IconName; size?: number; weight?: number; className?: string }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className ?? ""}`}><path d={PATH[name]} /></svg>
);

const TINT = ["#DDE9E1", "#E9E1D3", "#DCE4EE", "#EDDDD8", "#E5E0EC", "#DFE8D3"];
/** The first letters of a person's or shop's name on a soft colour, always the same one for the same name. */
export function Avatar({ name, size = 42, className }: { name: string; size?: number; className?: string }) {
  const sum = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center font-bold ${className ?? ""}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), fontSize: Math.round(size * 0.37), ...(!className && { background: TINT[sum % TINT.length] }) }}>
      {name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]?.toUpperCase()).join("")}
    </span>
  );
}

/** A picture on a rounded square, in front of goods, money and settings. */
export const Pic = ({ name, size = 42, good }: { name: IconName; size?: number; good?: boolean }) => (
  <span aria-hidden className={`inline-flex shrink-0 items-center justify-center ${good ? "bg-good text-good-ink" : "bg-[var(--fill)]"}`} style={{ width: size, height: size, borderRadius: size > 60 ? 24 : 12 }}>
    <Icon name={name} size={Math.round(size * 0.52)} weight={1.8} />
  </span>
);

const GOODS: Record<string, IconName> = { sheet: "sheet", door: "door", kg: "kg", tub: "tub", bottle: "tub", litre: "tub", box: "tub", packet: "tub" };
/** The picture for goods, chosen by how they are counted. */
export const goodsIcon = (word: string | undefined): IconName => GOODS[word ?? ""] ?? "piece";

/** The app's own sign, on the menu and where people sign in. */
export const Mark = ({ size = 40 }: { size?: number }) => (
  <span aria-hidden className="inline-flex shrink-0 items-center justify-center bg-pine-tile text-pine" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}><Icon name="sheet" size={Math.round(size * 0.6)} weight={1.9} /></span>
);
