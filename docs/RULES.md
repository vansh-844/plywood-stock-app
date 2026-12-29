# The shop's rules

Each rule has a test. The accountant has **not** confirmed the ones marked *check*.

## A bill's amount (`src/lib/bill-math.ts`)

For each line, in this order: size × count × price → less the line's discount → less its share of the bill's discount → tax. The bill's total is then rounded to the nearest rupee, and the difference is shown as Rounding.

- Prices are before tax. Square feet = length × width, divided by 144 if the size is in inches.
- The bill's discount is shared over lines by value, and the parts add up to the paisa.
- Tax is worked out per line in paise. CGST and SGST are each half. *Check: rounding tax to paise and only the total to a rupee.*
- IGST instead when the place of supply is another state. This is the customer's state (from the GST number, or typed), or the shop's state when they take the goods at the counter, which the person chooses on the bill. *Check: which one for a registered buyer from another state who collects.*
- From ₹50,000 before tax, a buyer without a GST number needs a name and address on the bill (Rule 46).

## Numbers

`26-27/1` for bills, `CN/26-27/1` returns, `R/26-27/1` receipts, `PV/26-27/1` money paid out. Each starts at 1 in April. No gaps, no repeats. The shop can put up to two letters in front. A GST bill number may have at most 16 characters.

## Workers' limits

A worker needs the owner's OK when:

- the discount is above their limit. It is measured against normal prices, so lowering a price counts too, and raising one line does not hide a cut on another,
- the credit on this bill is above the worker's own limit,
- the stock is not enough.

The owner types a PIN there, or answers on Today. An OK covers that bill only. If items, prices or the customer change afterwards, it is asked again. An owner sees the same warnings and can save anyway. Stock can go below zero this way, on purpose: the count was wrong, and the sale is real.

## When a customer gets no new bill

Two limits stop a bill for everyone, the owner too (`src/lib/block.ts`, used by the screen and the server). No PIN or OK gets past them.

- **Credit limit**, set by the owner for each customer. New customers start with the shop's usual limit. A bill is stopped if what they owe plus the unpaid part of the new bill is above it. If they already owe more, every bill is stopped, even one paid in full.
- **Days limit**, one number for the shop under Shop details. Empty means no such rule. If any payment is due for more days than this, every bill is stopped, even one paid in full. Days count from the bill's date, or the "Since" date of dues from before this app. At 45, day 45 is still fine and day 46 is not.

The way out is a payment, or the owner changing the limit. A walk-in bill has no account, so these limits do not see it, but a walk-in must pay in full.

To let a blocked customer buy when paying in full, return early in `whyBlocked` when `credit` is 0, and have the bill screen show the reason only once it is known how they pay.

## Payments and dues

- Extra cash is change and is not recorded. UPI, bank and cheque cannot be more than the bill.
- What is not paid goes on the customer's account. A walk-in cannot owe.
- Dues are aged from the bill's date. A payment for one bill clears that bill first. Everything else clears the oldest first (`src/lib/dues.ts`).
- A cancelled payment brings the old dues back with their old age.
- Many payments are saved together or not at all.

## Undoing

| What | When | Effect |
|---|---|---|
| Cancel a bill | Same calendar month, no returns on it. A worker only their own, same day, otherwise the owner's PIN | Stock back, dues back, the money undone or kept on account |
| Return items | Any time | A credit note. Full sheets and pieces go back in stock unless damaged. Cut pieces never do |
| Cancel a payment | Owner. A worker only their own, same day | Dues come back |
| Cancel goods in | Owner | Stock out again |

After the month ends only a return is possible, because the bill may already be in the GST return. Returning everything adds up to exactly the bill's total. *Check: a credit note's time limit under GST is not enforced.*

## Cut sizes

"Other size" is either cut from full sheets, which leave the stock whole, or made to order, which leaves no stock. The leftover is **not** tracked. See HOW-TO if that is wanted.

## The cash drawer

Should be there = what was left at the last closing + cash in − cash out since. Closing records the count and the difference. A change made to a closed day shows a note, and the closing itself is not altered.

## GST file (`src/server/gst.ts`)

An Excel file in the groups of GSTR-1: registered buyers, large sales to unregistered buyers in other states (above ₹1 lakh, since August 2024), other sales, returns, HSN split into B2B and B2C (since May 2025), and documents issued with the cancelled count. It is for the accountant, not for direct upload. Only for a regular GST registration, not composition.

## Known limits

- Old paper bills are not entered. Start with opening stock and dues.
- A return cannot be cancelled. Sell the item again instead.
- E-invoices and e-way bills are not made.
- Supplier dues are not kept, only what was paid.
- It needs the internet. A bill being typed is kept, but cannot be saved without it.
