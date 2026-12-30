"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

/** A sheet from the bottom of a phone, a box in the middle of a laptop. Show it by rendering it. The browser keeps the keyboard inside and closes on Escape. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    // Without a box to type in, the browser would pick the close button
    if (document.activeElement?.getAttribute("aria-label") === "Close") d.focus();
    return () => {
      d.close();
      if (before?.isConnected) before.focus();
    };
  }, []);
  return (
    <dialog ref={ref} tabIndex={-1} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`[--fill:var(--color-soft)] mx-auto mt-auto mb-0 max-h-[94dvh] w-full max-w-none overflow-y-auto rounded-t-[26px] bg-white px-[18px] pt-[18px] pb-[calc(22px+env(safe-area-inset-bottom))] outline-none md:my-auto md:rounded-3xl md:p-6 md:shadow-2xl ${wide ? "md:max-w-2xl" : "md:max-w-[480px]"}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="title min-w-0 break-words">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="icon-btn"><Icon name="x" size={21} weight={2.1} /></button>
      </div>
      {children}
    </dialog>
  );
}

/** Asks once more before something is cleared, removed or switched off. */
export function Confirm({ title, children, button, onYes, onClose }: { title: string; children?: ReactNode; button: string; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      {children && <p className="mb-5 text-[17px]">{children}</p>}
      <div className="flex gap-2.5">
        <button type="button" className="btn btn-out flex-1" onClick={() => (onClose(), onYes())}>{button}</button>
        <button type="button" className="btn btn-big" onClick={onClose}>Go back</button>
      </div>
    </Dialog>
  );
}
