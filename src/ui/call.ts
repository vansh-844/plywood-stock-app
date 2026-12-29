"use client";
import { useRef, useState } from "react";
import type { z } from "zod";
import type { Actions as ShopActions } from "@/server/actions";
import type { AdminActions } from "@/server/admin";

type Actions = ShopActions & AdminActions;
type Open = { signInAdmin: object; signInOwner: object; signInPin: object; addThisDevice: object; signOut: object };
type In<K> = K extends keyof Actions ? z.input<Actions[K]["input"]> : object;
export type Out<K> = K extends keyof Actions ? Awaited<ReturnType<Actions[K]["run"]>> : null;

export class CallError extends Error {
  constructor(message: string, readonly code?: string, readonly lines?: Record<number, string>) {
    super(message);
  }
}

/** Runs one action on the server. Every save in the app goes through here. */
export async function call<K extends keyof Actions | keyof Open>(name: K, input: In<K>): Promise<Out<K>> {
  let res: Response, body: { data?: Out<K>; error?: string; code?: string; lines?: Record<number, string> };
  // The shop this page shows. The server refuses if another one is open by now
  const shop = document.querySelector<HTMLElement>("[data-shop]")?.dataset.shop;
  try {
    res = await fetch(`/api/do/${name}`, { method: "POST", headers: { "content-type": "application/json", ...(shop && { "x-shop": shop }) }, body: JSON.stringify(input), signal: AbortSignal.timeout(20_000) });
    body = await res.json();
  } catch {
    throw new CallError("Not saved yet. Check the internet, then press the button again. It will not be saved twice.", "offline");
  }
  if (!res.ok) throw new CallError(body.error ?? "Something went wrong. Try again", body.code, body.lines);
  return body.data as Out<K>;
}

/** Keeps a button from being pressed twice and holds the error to show. */
export function useCall() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CallError | null>(null);
  const running = useRef(false);
  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      return await work();
    } catch (e) {
      setError(e instanceof CallError ? e : new CallError("Something went wrong. Try again"));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

export const newId = () => crypto.randomUUID();

/** Laptop layout. Only for event handlers. Use CSS for looks. */
export const wide = () => window.matchMedia("(width >= 48rem)").matches;
