"use client";
import dynamic from "next/dynamic";
import { Bones } from "@/ui/skeleton";
import { PaymentFormBones } from "./payment-bones";

/** Lines being typed live in this browser, so this part is not rendered on the server. */
export const PaymentsForm = dynamic(() => import("./payments-form").then((m) => m.PaymentsForm), { ssr: false, loading: () => <Bones now className="flex-none!"><PaymentFormBones /></Bones> });
