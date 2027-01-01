import Link from "next/link";
import { Head } from "@/ui/bits";
import { Icon } from "@/ui/icons";
import type { OwnExpense } from "@/server/summary";
import { AddExpense } from "./sales/add-expense";

/**
 * Titles of the main lists with their buttons. The page and what stands there while it opens use the same one, so a button can be pressed at once.
 * Without `owner` it is not known yet who is looking: the owner's buttons are then there for the owner only, by what the menu knows.
 */
type Who = { owner?: boolean };
const only = (owner: boolean | undefined) => (owner === undefined ? "owner-only" : "");

/** `own`: the expenses this person wrote today. Not known while the page is opening. */
export const SalesHead = ({ own }: { own?: OwnExpense[] }) => <Head title="Sales"><Link className="btn btn-main max-md:basis-full!" href="/bills/new"><Icon name="plus" size={19} />New bill</Link><Link className="btn btn-big" href="/returns"><Icon name="ret" size={19} />Sale returns</Link><AddExpense own={own} /></Head>;
export const PurchasesHead = ({ owner }: Who) => <Head title="Purchases"><Link className="btn btn-main" href="/purchases/new"><Icon name="plus" size={19} />New purchase</Link>{owner !== false && <Link className={`btn btn-big ${only(owner)}`} href="/purchase-returns"><Icon name="ret" size={19} />Purchase returns</Link>}</Head>;
export const PartiesHead = () => <Head title="Parties"><Link className="btn btn-main max-md:bg-soft2 max-md:text-ink" href="/customers/new"><Icon name="plus" size={19} />New party</Link></Head>;
export const StockHead = ({ owner }: Who) => <Head title="Stock">{owner !== false && <Link className={`btn btn-big ${only(owner)}`} href="/stock/new"><Icon name="plus" size={19} />New item</Link>}<Link className="btn btn-main" href="/purchases/new"><Icon name="truck" />New purchase</Link></Head>;
/** Reports and Today are one place in the menu. The owner lands on the first. */
export const OwnerTabs = ({ at }: { at: "reports" | "today" }) => (
  <nav aria-label="Reports or today" className="seg w-full max-md:mt-0 md:w-80">
    <Link href="/reports" aria-current={at === "reports" ? "page" : undefined}>Reports</Link>
    <Link href="/today" aria-current={at === "today" ? "page" : undefined}>Today</Link>
  </nav>
);
