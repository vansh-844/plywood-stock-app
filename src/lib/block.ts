/**
 * When a new bill for a party stops: they would owe more than their credit limit. The bill screen and the server both ask here.
 * Only the owner gets past it: they save anyway, type their PIN, or allow the worker's request.
 * Late payments never stop a bill. They only show under Due now.
 */
import { inr } from "./money";

export type Account = {
  name: string;
  /** What they owe now, before this bill */
  balance: number;
  creditLimit: number;
};

/** `credit` is the part of the new bill that is not paid now. `owes` is what they would owe after it. */
export function overLimit(c: Account, credit: number): { owes: number; text: string } | null {
  const owes = c.balance + credit;
  if (c.balance > c.creditLimit) return { owes, text: `${c.name} owes ${inr(c.balance)}. The credit limit is ${inr(c.creditLimit)}.` };
  if (owes > c.creditLimit) return { owes, text: `${c.name} would owe ${inr(owes)}. The credit limit is ${inr(c.creditLimit)}. Take ${inr(owes - c.creditLimit)} more now.` };
  return null;
}
