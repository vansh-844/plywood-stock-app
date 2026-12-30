"use client";
import { Children, useEffect, useRef, useState, type ReactNode } from "react";

/** Rows of a long list that are drawn at once. More come while scrolling, before the end is in sight. */
export const STEP = 50;

/** Stands at the end of what is drawn, and calls when it is nearly in sight. Give it a `key` that changes with each part. */
export function Below({ onSeen, children }: { onSeen: () => void; children?: ReactNode }) {
  const at = useRef<HTMLDivElement>(null), seen = useRef(onSeen);
  useEffect(() => { seen.current = onSeen; });
  useEffect(() => {
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) (o.disconnect(), seen.current()); }, { rootMargin: "1200px 0px" });
    o.observe(at.current!);
    return () => o.disconnect();
  }, []);
  return <div ref={at} data-below>{children}</div>;
}

/** A list that draws its rows as they are needed. The rows are here already, so nothing is asked from the server. */
export function LazyRows({ name, children }: { name: string; children: ReactNode }) {
  const all = Children.toArray(children), [n, setN] = useState(STEP);
  useKept(name, { n }, (was) => setN(was.n));
  return <><div className="list">{all.slice(0, n)}</div>{all.length > n && <Below key={n} onSeen={() => setN(n + STEP)} />}</>;
}

type Place<T> = T & { y: number };
/**
 * Remembers how a list looked when a link on it was opened, so the back button returns to the same place in it.
 * It is kept with that step of the browser's history: opening the list anew starts from the top.
 */
export function useKept<T extends object>(name: string, now: T, back: (was: T) => void) {
  const key = `list:${name}`, latest = useRef({ now, back });
  useEffect(() => { latest.current = { now, back }; });
  useEffect(() => {
    const keep = (e: MouseEvent) => {
      if ((e.target as Element).closest?.("main a[href]")) history.replaceState({ ...history.state, [key]: { ...latest.current.now, y: scrollY } }, "");
    };
    window.addEventListener("click", keep, true);
    const was = history.state?.[key] as Place<T> | undefined;
    let frame = 0, until = 0;
    const stop = () => cancelAnimationFrame(frame);
    if (was) {
      latest.current.back(was);
      // The rows may still be on their way. Whoever scrolls in the meantime stays where they are
      const go = (t: number) => {
        until ||= t + 4000;
        if (document.documentElement.scrollHeight - innerHeight >= was.y) scrollTo(0, was.y);
        else if (t < until) frame = requestAnimationFrame(go);
      };
      frame = requestAnimationFrame(go);
      for (const e of ["wheel", "touchstart", "keydown"]) window.addEventListener(e, stop, { once: true, passive: true });
    }
    return () => {
      stop();
      window.removeEventListener("click", keep, true);
      for (const e of ["wheel", "touchstart", "keydown"]) window.removeEventListener(e, stop);
    };
  }, [key]);
}
