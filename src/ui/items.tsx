"use client";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { find } from "@/lib/search";
import type { Item, Size } from "@/server/queries";
import { wide } from "./call";
import { Combo } from "./combo";
import { goodsIcon, Pic } from "./icons";

export const itemWords = (i: Item) => [i.name, i.category, i.brand, i.grade].join(" ");
type Pick = { item: Item; size: Size };

/** Finds an item. A laptop lists every size on its own line, a phone lists each item once and asks the size next. */
export function ItemPicker({ items, text, onText, onPick, label = "Add an item", placeholder = "Item name, like 18 ply", inputRef, autoFocus, onKey, everySize, invalid, big = true }: {
  items: Item[]; text: string; onText: (t: string) => void; onPick: (item: Item, size: Size) => void; label?: string; placeholder?: string; inputRef?: React.Ref<HTMLInputElement>; autoFocus?: boolean;
  onKey?: (e: React.KeyboardEvent<HTMLInputElement>) => void; everySize?: boolean; invalid?: boolean; big?: boolean;
}) {
  const flat = everySize || (text !== "" && wide());
  const all: Pick[] = flat ? items.flatMap((item) => item.sizes.map((size) => ({ item, size }))) : items.map((item) => ({ item, size: item.sizes[0] }));
  const found = find(text, all, ({ item, size }) => `${itemWords(item)} ${flat ? sizeText(size, item.dimUnit) : item.sizes.map((s) => sizeText(s, item.dimUnit)).join(" ")}`, 12);
  return (
    <Combo big={big} label={label} text={text} onText={onText} options={found} keyOf={(p) => p.size.id} onPick={(p) => onPick(p.item, p.size)} inputRef={inputRef} autoFocus={autoFocus} onKey={onKey} placeholder={placeholder} invalid={invalid}
      empty={text.trim() ? "Nothing on the list matches" : undefined}
      render={({ item, size }) => {
        const sizes = flat ? [size] : item.sizes, none = sizes.every((s) => s.qty <= 0);
        return (
          <span className="flex items-center gap-3">
            <Pic name={goodsIcon(item.word)} />
            <span className="min-w-0 flex-1">
              <span className="name">{item.name}{flat && size.length ? `, ${sizeText(size, item.dimUnit)}` : ""}</span>
              <span className={none ? "bad" : "hint block"}>
                {none ? "None in stock" : item.unit === "sqft" && !flat ? sizes.filter((s) => s.qty > 0).map((s) => `${s.qty} of ${sizeText(s, item.dimUnit)}`).join(", ") : `${count(sizes[0].qty, item.word)} in stock`}
              </span>
            </span>
            <span className="num font-bold">{inr(item.rate)}<span className="font-medium text-muted"> / {rateUnit(item.unit, item.word)}</span></span>
          </span>
        );
      }} />
  );
}
