import Link from "next/link";
import { Head } from "@/ui/bits";
import { Icon } from "@/ui/icons";

/**
 * Titles of the main lists with their buttons. The page and what stands there while it opens use the same one, so a button can be pressed at once.
 * Without `owner` it is not known yet who is looking: the owner's buttons are then there for the owner only, by what the menu knows.
 */
type Who = { owner?: boolean };
const only = (owner: boolean | undefined) => (owner === undefined ? "owner-only" : "");

export const SalesHead = () => <Head title="Sales"><Link className="btn btn-main" href="/bills/new"><Icon name="plus" size={19} />New bill</Link><Link className="btn btn-big" href="/returns"><Icon name="ret" size={19} />Sale returns</Link></Head>;
export const PurchasesHead = ({ owner }: Who) => <Head title="Purchases"><Link className="btn btn-main" href="/purchases/new"><Icon name="plus" size={19} />New purchase</Link>{owner !== false && <Link className={`btn btn-big ${only(owner)}`} href="/purchase-returns"><Icon name="ret" size={19} />Purchase returns</Link>}</Head>;
export const PartiesHead = () => <Head title="Parties"><Link className="btn btn-main max-md:bg-soft2 max-md:text-ink" href="/customers/new"><Icon name="plus" size={19} />New party</Link></Head>;
export const StockHead = ({ owner }: Who) => <Head title="Stock">{owner !== false && <Link className={`btn btn-big ${only(owner)}`} href="/stock/new"><Icon name="plus" size={19} />New item</Link>}<Link className="btn btn-main" href="/purchases/new"><Icon name="truck" />New purchase</Link></Head>;
