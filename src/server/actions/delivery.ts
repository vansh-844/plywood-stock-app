import "server-only";
import { z } from "zod";
import { fullDay } from "@/lib/dates";
import { action, lockBusiness, log, type Ctx } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";

/** Turns the choices on the screen into the bill's columns. The driver is copied, so an old bill keeps the driver it had. */
export async function readDelivery(ctx: Ctx, d: z.output<typeof f.delivery>) {
  const driver = d.driverId ? await ctx.tx.maybe("select id, name, phone from drivers where id = $1", [d.driverId]) : null;
  if (d.driverId && !driver) throw new UserError("Choose the driver again");
  if (d.vehicle && !(await ctx.tx.maybe("select 1 as x from vehicles where driver_id = $1 and number = $2", [driver?.id ?? null, d.vehicle]))) throw new UserError("Choose the vehicle again");
  return { delivery_date: d.date, delivery_at: d.at, driver_id: driver?.id ?? null, driver_name: driver?.name ?? "", driver_phone: driver?.phone ?? "", vehicle_number: d.vehicle };
}

/** The delivery of a saved bill. Money, items and stock stay as they are, so anyone can do it. */
export const saveDelivery = action({
  input: z.object({ billId: f.id, delivery: f.delivery }),
  async run(ctx, { billId, delivery }) {
    const row = await readDelivery(ctx, delivery), keys = Object.keys(row) as (keyof typeof row)[];
    const b = await ctx.tx.maybe(`update bills set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 and status = 'ok' returning number`, [billId, ...keys.map((k) => row[k])]);
    if (!b) throw new UserError("This bill is cancelled or not there");
    const what = [row.delivery_date && fullDay(row.delivery_date), row.delivery_at && `to ${row.delivery_at}`, row.driver_name && `by ${row.driver_name}`, row.vehicle_number].filter(Boolean).join(", ");
    await log(ctx, "delivery", `Delivery of bill ${b.number}: ${what || "nothing set"}`, { id: billId, link: `/bills/${billId}`, detail: row });
  },
});

/** A new driver, a changed name or phone, or one more vehicle for a driver. */
export const saveDriver = action({
  input: z.object({ id: f.id.nullable().default(null), name: f.name, phone: f.phone.default(""), vehicle: f.vehicle.default("") }),
  async run(ctx, d) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const same = await tx.maybe("select name from drivers where id is distinct from $1 and ((phone = $2 and phone <> '') or (phone = $2 and lower(name) = lower($3)))", [d.id, d.phone, d.name]);
    if (same) throw new UserError(d.phone ? `${same.name} already has this phone number. Choose them from the list` : `${same.name} is already a driver. Choose them from the list, or add a phone number`, { code: "repeat" });
    let id = d.id;
    if (id) {
      const old = await tx.maybe("select name, phone from drivers where id = $1", [id]);
      if (!old) throw new UserError("Driver not found");
      if (old.name !== d.name || old.phone !== d.phone) {
        await tx.many("update drivers set name = $2, phone = $3 where id = $1", [id, d.name, d.phone]);
        await log(ctx, "driver", `Changed driver ${d.name}`, { id, detail: { name: [old.name, d.name], phone: [old.phone, d.phone] } });
      }
    } else {
      id = await tx.insert("drivers", { business_id, name: d.name, phone: d.phone });
      await log(ctx, "driver", `Added driver ${d.name}`, { id });
    }
    if (d.vehicle && !(await tx.maybe("select 1 as x from vehicles where driver_id = $1 and number = $2", [id, d.vehicle]))) {
      await tx.insert("vehicles", { business_id, driver_id: id, number: d.vehicle });
      if (d.id) await log(ctx, "driver", `Added vehicle ${d.vehicle} for ${d.name}`, { id });
    }
    const vehicles = (await tx.many<{ number: string }>("select number from vehicles where driver_id = $1 order by created_at", [id])).map((v) => v.number);
    return { id, name: d.name, phone: d.phone, vehicles };
  },
});
