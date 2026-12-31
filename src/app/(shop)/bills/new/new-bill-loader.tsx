"use client";
import dynamic from "next/dynamic";
import { Head } from "@/ui/bits";
import { NewBillBones } from "./new-bill-bones";

/** Each bill starts with a number of its own made in this browser, so this part is not rendered on the server. */
export const NewBill = dynamic(() => import("./new-bill").then((m) => m.NewBill), { ssr: false, loading: () => <div className="page max-w-[720px]"><Head title="New bill" back="/sales" /><NewBillBones now /></div> });
