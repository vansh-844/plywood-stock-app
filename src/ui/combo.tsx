"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { wide } from "./call";
import { Icon, Pic, type IconName } from "./icons";

/**
 * A box to type in with a list of matches under it. Arrows and Enter work, and so does tapping.
 * `extra` is a last line such as "Add Ramesh as a new customer". `first` is a line on top while nothing is typed, picked by Enter alone.
 */
export function Combo<T>({ label, showLabel, text, onText, options, keyOf, render, onPick, extra, placeholder, inputRef, invalid, onKey, autoFocus, big, icon, empty, first }: {
  label: string; showLabel?: boolean; text: string; onText: (t: string) => void; options: T[]; keyOf: (t: T) => string; render: (t: T) => ReactNode; onPick: (t: T) => void;
  extra?: { label: string; onPick: () => void }; first?: { label: string; sub: string; icon: IconName; onPick: () => void } | false; placeholder?: string; inputRef?: Ref<HTMLInputElement>; invalid?: boolean; onKey?: (e: KeyboardEvent<HTMLInputElement>) => void; autoFocus?: boolean; big?: boolean; icon?: IconName;
  empty?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false), [at, setAt] = useState(0), [moved, setMoved] = useState(false);
  const top = first && !text.trim() ? first : null, from = top ? 1 : 0, last = from + options.length;
  const n = last + (extra ? 1 : 0), on = Math.min(at, n - 1), show = open && (n > 0 || !!empty);
  // Makes room for the matches when the box is low on the screen. A phone has its keyboard there too
  const whole = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (show && list.current && list.current.getBoundingClientRect().bottom > innerHeight * (wide() ? 0.87 : 0.55)) whole.current?.scrollIntoView({ block: "start" });
  }, [show, n]);
  const pick = (i: number) => {
    setOpen(false);
    setAt(0);
    setMoved(false);
    if (i < from) top!.onPick();
    else if (i < last) onPick(options[i - from]);
    else extra?.onPick();
  };
  const move = (by: number) => (setMoved(true), setAt((on + by + n) % n));
  const line = (i: number) => ({ id: `${id}-${i}`, role: "option", "aria-selected": i === on, onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(), onClick: () => pick(i), onMouseMove: () => i !== on && setAt(i) });
  const looks = (i: number) => `flex min-h-[62px] items-center gap-3 rounded-[14px] px-3 py-1.5 ${i === on ? "bg-soft [--fill:white]" : ""}`;
  return (
    <div ref={whole} className="relative scroll-mt-3">
      <label htmlFor={id} className={showLabel ? "label" : "sr-only"}>{label}</label>
      <span className="relative block">
      <input ref={inputRef} id={id} className={`field ${big ? "search" : icon ? "pl-11" : ""}`} role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={show && n ? `${id}-${on}` : undefined} aria-invalid={invalid || undefined} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
        placeholder={placeholder} value={text} autoFocus={autoFocus}
        onChange={(e) => (onText(e.target.value), setOpen(true), setAt(0), setMoved(false))} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (show && n && e.key === "ArrowDown") (e.preventDefault(), move(1));
          else if (show && n && e.key === "ArrowUp") (e.preventDefault(), move(-1));
          else if (show && n && e.key === "Enter" && !e.ctrlKey && !e.metaKey && (text.trim() || moved || top)) (e.preventDefault(), e.stopPropagation(), pick(on));
          else if (show && e.key === "Escape") (e.preventDefault(), e.stopPropagation(), setOpen(false));
          else onKey?.(e);
        }} />
        {(big || icon) && <span className={`pointer-events-none absolute inset-y-0 flex items-center ${big ? "left-[18px]" : "left-3.5"}`}><Icon name={big ? "search" : icon!} size={big ? 22 : 20} weight={big ? 2.2 : 2} /></span>}
      </span>
      {show && (
        <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-30 mt-2 flex max-h-[55dvh] flex-col gap-0.5 overflow-y-auto *:shrink-0 rounded-[20px] bg-white p-2 shadow-[0_0_0_1px_var(--color-line),0_18px_44px_rgb(16_41_31/0.16)] [--fill:var(--color-soft)]">
          {top && <li {...line(0)} className={looks(0)}><Pic name={top.icon} /><span className="min-w-0 flex-1"><span className="name">{top.label}</span><span className="hint block">{top.sub}</span></span></li>}
          {options.map((o, i) => <li key={keyOf(o)} {...line(from + i)} className={`${looks(from + i)} *:w-full`}>{render(o)}</li>)}
          {!options.length && empty && <li role="presentation" className="px-3 py-3 text-muted">{empty}</li>}
          {extra && <li {...line(last)} className={`${looks(last)} font-bold`}><Pic name="plus" />{extra.label}</li>}
        </ul>
      )}
    </div>
  );
}
