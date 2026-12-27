"use client";
import { useEffect, useState } from "react";

/** State that survives a closed tab or a dead battery. Only use it in parts that are not rendered on the server. */
export function useStored<T extends object>(key: string, make: () => T) {
  const [value, set] = useState<T>(() => {
    try {
      const old = localStorage.getItem(key);
      if (old) return { ...make(), ...JSON.parse(old) };
    } catch {}
    return make();
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }, [key, value]);
  return [value, set] as const;
}
