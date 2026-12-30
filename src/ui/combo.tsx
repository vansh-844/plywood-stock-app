"use client";
import { useId, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Icon, Pic, type IconName } from "./icons";

/**
 * A box to type in with a list of matches under it. Arrows and Enter work, and so does tapping.
 * `extra` is a last line such as "Add Ramesh as a new customer".
 */
export function Combo<T>({ label, showLabel, text, onText, options, keyOf, render, onPick, extra, placeholder, inputRef, invalid, onKey, autoFocus, big, icon, empty }: {
  label: string; showLabel?: boolean; text: string; onText: (t: string) => void; options: T[]; keyOf: (t: T) => string; render: (t: T) => ReactNode; onPick: (t: T) => void;
  extra?: { label: string; onPick: () => void }; placeholder?: string; inputRef?: Ref<HTMLInputElement>; invalid?: boolean; onKey?: (e: KeyboardEvent<HTMLInputElement>) => void; autoFocus?: boolean; big?: boolean; icon?: IconName;
  empty?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false), [at, setAt] = useState(0);
  const n = options.length + (extra ? 1 : 0), on = Math.min(at, n - 1), show = open && (n > 0 || !!empty);
  const pick = (i: number) => {
    setOpen(false);
    setAt(0);
    if (i < options.length) onPick(options[i]);
    else extra?.onPick();
  };
  return (
    <div className="relative">
      <label htmlFor={id} className={showLabel ? "label" : "sr-only"}>{label}</label>
      <span className="relative block">
      <input ref={inputRef} id={id} className={`field ${big ? "search" : icon ? "pl-11" : ""}`} role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={show && n ? `${id}-${on}` : undefined} aria-invalid={invalid || undefined} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
        placeholder={placeholder} value={text} autoFocus={autoFocus}
        onChange={(e) => (onText(e.target.value), setOpen(true), setAt(0))} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (show && n && e.key === "ArrowDown") (e.preventDefault(), setAt((on + 1) % n));
          else if (show && n && e.key === "ArrowUp") (e.preventDefault(), setAt((on - 1 + n) % n));
          else if (show && n && e.key === "Enter" && text.trim()) (e.preventDefault(), e.stopPropagation(), pick(on));
          else if (show && e.key === "Escape") (e.preventDefault(), e.stopPropagation(), setOpen(false));
          else onKey?.(e);
        }} />
        {(big || icon) && <span className={`pointer-events-none absolute inset-y-0 flex items-center ${big ? "left-[18px]" : "left-3.5"}`}><Icon name={big ? "search" : icon!} size={big ? 22 : 20} weight={big ? 2.2 : 2} /></span>}
      </span>
      {show && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-30 mt-2 flex max-h-[55dvh] flex-col gap-0.5 overflow-y-auto *:shrink-0 rounded-[20px] bg-white p-2 shadow-[0_0_0_1px_var(--color-line),0_18px_44px_rgb(16_41_31/0.16)] [--fill:var(--color-soft)]">
          {options.map((o, i) => (
            <li key={keyOf(o)} id={`${id}-${i}`} role="option" aria-selected={i === on} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)} onMouseMove={() => i !== on && setAt(i)}
              className={`flex min-h-[62px] items-center rounded-[14px] px-3 py-1.5 *:w-full ${i === on ? "bg-soft [--fill:white]" : ""}`}>{render(o)}</li>
          ))}
          {!options.length && empty && <li role="presentation" className="px-3 py-3 text-muted">{empty}</li>}
          {extra && (
            <li id={`${id}-${options.length}`} role="option" aria-selected={on === options.length} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(options.length)}
              className={`flex min-h-[62px] items-center gap-3 rounded-[14px] px-3 py-1.5 font-bold ${on === options.length ? "bg-soft [--fill:white]" : ""}`}><Pic name="plus" />{extra.label}</li>
          )}
        </ul>
      )}
    </div>
  );
}
