/**
 * When a customer may not get a new bill. The bill screen and the server both ask here.
 * Nobody can save past these, not even the owner. The way out is a payment, or the owner changing the limit.
 */
import { inr } from "./money";

export type Account = {
  name: string;
  /** What they owe now, before this bill */
  balance: number;
  creditLimit: number;
  /** Age of their oldest unpaid due, counted from the bill's date */
  oldestDays: number;
};

/** `credit` is the part of the new bill that is not paid now. */
export function whyBlocked(c: Account, credit: number, maxDueDays: number | null): string[] {
  const why: string[] = [];
  if (c.balance > c.creditLimit) why.push(`${c.name} owes ${inr(c.balance)}. The credit limit is ${inr(c.creditLimit)}.`);
  else if (c.balance + credit > c.creditLimit)
    why.push(`${c.name} would owe ${inr(c.balance + credit)}. The credit limit is ${inr(c.creditLimit)}. Take ${inr(c.balance + credit - c.creditLimit)} more now.`);
  if (maxDueDays !== null && c.balance > 0 && c.oldestDays > maxDueDays)
    why.push(`${c.name} has a payment due for ${c.oldestDays} days. The most allowed is ${maxDueDays} days.`);
  return why;
}
