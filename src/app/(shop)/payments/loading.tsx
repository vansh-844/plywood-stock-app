import { Head } from "@/ui/bits";
import { Bones } from "@/ui/skeleton";
import { PaymentBones } from "./payment-bones";

export default function Loading() {
  return <><Head title="Payments" /><Bones><div className="pay-out-only seg text-muted md:w-[600px]">{["Money received", "Money paid out", "Party paid supplier"].map((t) => <span key={t}>{t}</span>)}</div><PaymentBones /></Bones></>;
}
