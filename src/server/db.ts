import "server-only";
import pg from "pg";
import { pgConfig } from "@/lib/pg-config";

// Money is bigint paise and always below 2^53. Quantities have at most 3 decimals.
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(1082, (s) => s); // date stays "YYYY-MM-DD"

let pool: pg.Pool | undefined;
export function getPool(): pg.Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    pool = new pg.Pool({ ...pgConfig(url), max: Number(process.env.DATABASE_POOL ?? 5), idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
    pool.on("error", (e) => console.error("database connection lost", e.message));
  }
  return pool;
}
/** For scripts, so they can end. */
export const closePool = () => pool?.end();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export class Tx {
  constructor(private client: pg.ClientBase) {}
  async many<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.client.query(sql, params)).rows as T[];
  }
  async maybe<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
    return ((await this.client.query(sql, params)).rows[0] as T) ?? null;
  }
  async one<T = Row>(sql: string, params: unknown[] = []): Promise<T> {
    const r = await this.maybe<T>(sql, params);
    if (!r) throw new Error("expected a row");
    return r;
  }
  /** Table and column names come from our own code, never from a request. */
  async insert(table: string, row: Row): Promise<string> {
    const keys = Object.keys(row).filter((k) => row[k] !== undefined);
    const sql = `insert into ${table} (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`;
    const back = NO_ID.has(table) ? "" : " returning id";
    return (await this.client.query(sql + back, keys.map((k) => row[k]))).rows[0]?.id;
  }
}
const NO_ID = new Set(["stock_movements", "customer_entries", "supplier_entries", "change_log"]);

/**
 * Runs work for one business, saved whole or not at all. The database only shows this business's rows.
 * The setting lasts for this transaction only, which is what a transaction-mode pooler needs.
 */
export async function inBusiness<T>(businessId: string | null, work: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    await client.query("select set_config('app.business_id', $1, true)", [businessId ?? ""]);
    try {
      const out = await work(new Tx(client));
      await client.query("commit");
      return out;
    } catch (e) {
      await client.query((e as { keep?: boolean }).keep ? "commit" : "rollback");
      throw e;
    }
  } catch (e) {
    if (!(e instanceof UserError)) broken = e as Error;
    throw e;
  } finally {
    client.release(broken);
  }
}

/** Something the person can fix. The message is shown to them as written. */
export class UserError extends Error {
  /** Which line is wrong, by position from 0 */
  lines?: Record<number, string>;
  /** Machine-readable, so a screen can offer the right next step */
  code?: string;
  /** Save what was done so far, such as a count of wrong PINs */
  keep?: boolean;
  constructor(message: string, more: { lines?: Record<number, string>; code?: string; keep?: boolean } = {}) {
    super(message);
    Object.assign(this, more);
  }
}
