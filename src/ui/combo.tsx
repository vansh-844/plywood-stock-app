"use client";
import { useId, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";

/**
 * A box to type in with a list of matches under it. Arrows and Enter work, and so does tapping.
 * `extra` is a last line such as "Add Ramesh as a new customer".
 */
export function Combo<T>({ label, showLabel, text, onText, options, keyOf, render, onPick, extra, placeholder, inputRef, invalid, onKey, autoFocus, big, empty }: {
  label: string; showLabel?: boolean; text: string; onText: (t: string) => void; options: T[]; keyOf: (t: T) => string; render: (t: T) => ReactNode; onPick: (t: T) => void;
  extra?: { label: string; onPick: () => void }; placeholder?: string; inputRef?: Ref<HTMLInputElement>; invalid?: boolean; onKey?: (e: KeyboardEvent<HTMLInputElement>) => void; autoFocus?: boolean; big?: boolean;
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
      <input ref={inputRef} id={id} className={`field ${big ? "min-h-14 text-[18px]" : ""}`} role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-autocomplete="list"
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
      {show && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-30 mt-1 max-h-[55dvh] overflow-y-auto rounded-xl border border-edge bg-white shadow-lg">
          {options.map((o, i) => (
            <li key={keyOf(o)} id={`${id}-${i}`} role="option" aria-selected={i === on} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)} onMouseMove={() => i !== on && setAt(i)}
              className={`min-h-13 border-b border-line px-4 py-2.5 last:border-0 ${i === on ? "bg-blue-light" : ""}`}>{render(o)}</li>
          ))}
          {!options.length && empty && <li role="presentation" className="px-4 py-3 text-muted">{empty}</li>}
          {extra && (
            <li id={`${id}-${options.length}`} role="option" aria-selected={on === options.length} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(options.length)}
              className={`flex min-h-13 items-center border-t border-line px-4 font-semibold text-blue ${on === options.length ? "bg-blue-light" : ""}`}>{extra.label}</li>
          )}
        </ul>
      )}
    </div>
  );
}
