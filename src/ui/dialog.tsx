"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** A box over the page. Show it by rendering it. The browser keeps the keyboard inside and closes on Escape. */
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
      className={`max-h-[94dvh] w-[calc(100vw-20px)] overflow-y-auto rounded-2xl outline-none bg-white p-4 sm:p-6 ${wide ? "max-w-2xl" : "max-w-md"}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 className="pt-2">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-2xl hover:bg-page">×</button>
      </div>
      {children}
    </dialog>
  );
}
