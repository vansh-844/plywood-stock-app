"use client";
import dynamic from "next/dynamic";

/** Lines being typed live in this browser, so this part is not rendered on the server. */
export const PaymentsForm = dynamic(() => import("./payments-form").then((m) => m.PaymentsForm), { ssr: false, loading: () => <p className="hint py-6">Opening</p> });
