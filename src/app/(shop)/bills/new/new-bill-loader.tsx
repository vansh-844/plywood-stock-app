"use client";
import dynamic from "next/dynamic";

/** Each bill starts with a number of its own made in this browser, so this part is not rendered on the server. */
export const NewBill = dynamic(() => import("./new-bill").then((m) => m.NewBill), { ssr: false, loading: () => <p className="hint py-6">Opening</p> });
