"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Way = { to: string } | "back";

/**
 * Stops someone from leaving a page with something typed on it, and asks first. Covers links, the back button, and closing or
 * reloading the tab, where the browser asks in its own words. `clear` empties the page.
 * Answers with `asking` while the question has to be shown, and `stay` and `go` for its buttons.
 */
export function useLeave(typed: boolean, clear: () => void) {
  const router = useRouter();
  const [asking, setAsking] = useState<Way | null>(null);
  const now = useRef({ typed, clear });
  // One extra step in the browser's history on this same page. The back button uses it up, and the page is still here
  const step = useRef(false);
  useEffect(() => { now.current = { typed, clear }; });

  const addStep = () => {
    if (step.current) return;
    step.current = true;
    history.pushState(null, "", location.href);
  };
  const leave = (way: Way) => {
    now.current.clear();
    now.current.typed = false;
    if (way === "back") return history.back();
    if (new URL(way.to).pathname === location.pathname) return;
    const path = way.to.slice(location.origin.length);
    if (step.current) router.replace(path);
    else router.push(path);
  };
  const leaveNow = useRef(leave);
  useEffect(() => { leaveNow.current = leave; });

  useEffect(() => { if (typed) addStep(); }, [typed]);
  useEffect(() => {
    const here = location.pathname;
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.origin !== location.origin) return;
      const same = a.pathname === location.pathname;
      if (!now.current.typed && !step.current && !same) return;
      // Before the link's own click
      e.preventDefault();
      e.stopPropagation();
      if (!now.current.typed) leaveNow.current({ to: a.href });
      // Signing in again must not cost what was typed
      else if (a.pathname === "/sign-in") window.open(a.href, "_blank");
      else setAsking({ to: a.href });
    };
    const back = () => {
      if (!step.current || location.pathname !== here) return;
      step.current = false;
      if (now.current.typed) setAsking("back");
      else history.back();
    };
    const close = (e: BeforeUnloadEvent) => { if (now.current.typed) e.preventDefault(); };
    // The browser can bring a closed page back as it was
    const shown = (e: PageTransitionEvent) => { if (e.persisted) now.current.clear(); };
    window.addEventListener("click", click, true);
    window.addEventListener("popstate", back);
    window.addEventListener("beforeunload", close);
    window.addEventListener("pageshow", shown);
    return () => {
      window.removeEventListener("click", click, true);
      window.removeEventListener("popstate", back);
      window.removeEventListener("beforeunload", close);
      window.removeEventListener("pageshow", shown);
    };
  }, []);

  return {
    asking,
    stay: () => (setAsking(null), addStep()),
    go: () => { if (asking) (setAsking(null), leave(asking)); },
  };
}
