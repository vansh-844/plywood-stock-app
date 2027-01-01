# The shop's rules

Each rule has a test. The accountant has **not** confirmed the ones marked *check*.

## A bill's amount (`src/lib/bill-math.ts`)

For each line, in this order: size × count × price → tax. Then freight and other charges are added. The bill's total is then rounded to the nearest rupee, and the difference is shown as Rounding.

- Prices are before tax. Square feet = length × width, divided by 144 if the size is in inches.
- No discounts are given since 30 Dec 2026. Older bills keep theirs, and still show and print them. The server refuses a new one.
- Freight and one other charge, with what it is for, are added after GST and have none on them. They are part of the total and of what goes on credit, and are not a discount or a price. The GST file shows their sum on its first sheet, outside the taxable value. *Check: GST on freight. The official bill is made in other software.*
- GST can be by item (each item's own rate), one percentage for the bill, an amount typed in, or none. A typed amount is shared over the lines by value, and the parts add up to the paisa. The shop makes its official bill in other software, so a bill without GST has the same numbers and the same sheet as the rest.
- Tax is worked out per line in paise. CGST and SGST are each half. *Check: rounding tax to paise and only the total to a rupee.*
- IGST instead when the place of supply is another state. This is the customer's state (from the GST number, or typed), or the shop's state when they take the goods at the counter, which the person chooses on the bill. *Check: which one for a registered buyer from another state who collects.*
- From ₹50,000 before tax, a buyer without a GST number needs a name and address on the bill (Rule 46).

## Numbers

`26-27/1` for bills, `CN/26-27/1` sale returns, `P/26-27/1` purchases, `PR/26-27/1` purchase returns, `R/26-27/1` receipts, `PV/26-27/1` money paid out. Each starts at 1 in April. No gaps, no repeats. The shop can put up to two letters in front. A GST bill number may have at most 16 characters.

## Workers' limits

A worker needs the owner's OK when:

- the prices are further below normal than their limit. Raising one line does not hide a cut on another,
- the party goes over the credit limit (below),
- the credit on this bill is above the worker's own limit,
- the stock is not enough.

The owner types a PIN there, or answers on Reports or Today. An OK covers that bill only. If items, prices or the customer change afterwards, it is asked again. An owner sees the same warnings and can save anyway. Stock can go below zero this way, on purpose: the count was wrong, and the sale is real.

## The credit limit

Set by the owner for each party. New ones start with the shop's usual limit. A bill is stopped for everyone, the owner too, if what they owe plus the unpaid part of the bill is above it (`src/lib/block.ts`, used by the screen and the server). If they already owe more, every bill is stopped, even one paid in full.

Only the owner can let it through, for that one bill:

- the owner's PIN on the spot, or "Allow and save" when the owner makes the bill,
- "Request override": the bill is held, and the worker sends the owner a WhatsApp message with a link (`/ok/<id>`). The link gives no right by itself. The owner has to be signed in, or signs in first, and then allows or denies. The same request is on Reports and Today.

The message goes to "Phone for override requests" under Shop details, or else to the shop's phone. The worker taps to send it. Nothing is sent by itself, which would need a paid message service.

A walk-in bill has no account, so the limit does not see it, but a walk-in must pay in full.

Every bill starts on credit, for saved retail customers too. Only a walk-in, chosen by name in the customer box, starts as cash in full. Old dues can be taken from New bill itself ("Take a payment now"), because going to Payments would clear the bill.

## Payment days

How many days a party has to pay a bill. One usual number for the shop (30 to start), which each party can have changed. It only shows who has to pay today or is late, under Parties and on Today. **It never stops a bill.** Days count from the bill's date, or the "Since" date of dues from before this app. (Until 30 Dec 2026 a days limit did stop bills. The owner said the two are one thing.)

## Sales, parties and purchases

- Every new bill is retail or wholesale, asked first and saved (`bills.sale_type`). Bills from before have neither. A wholesale bill needs a party by name. Say "party" for wholesale buyers and "customer" for retail ones.
- Remarks print on the bill. Delivery date, place, driver and vehicle are optional and can be changed later. A driver is kept once and can have many vehicles.
- A purchase adds stock and adds its total to what the shop owes the supplier. Workers enter the counts. Only the owner sees rates, totals and supplier balances, and can fill in rates later. An item with no rate counts as nothing until then.

## Printing with and without rate

A bill prints with rate, or without for whoever takes the goods (`?rate=no`, `billPdf(..., { rate: false })`). Without rate leaves out every bit of money: rates, amounts, GST, freight and charges, total, payments and the balance. It is headed BILL, never TAX INVOICE. Both show the driver's name, phone and vehicle, when there is a driver.

## The balance on a bill

A bill for a party prints what they owed before it, what it adds, what they owe after it, and their last payment (`bills.balance_before`, `last_paid`). These are kept as they were when the bill was saved, so a copy printed later is the same. A payment made with the same bill is not the "last payment". Nothing is printed for a walk-in, a cancelled bill, a party who owes nothing before and after, or a bill from before 30 Dec 2026 that has no balance kept.

## The last price

After a party is chosen, New bill shows what they paid last for each item, with a button to use it. It never changes the price by itself, so a worker's limit still counts from the normal price. It goes by item, not size, because prices are per sq ft or piece. Cancelled bills do not count, and an old discount is taken off first.

## Balances without money

Both are in `adjustments`, never in `payments`, so they do not touch the cash drawer or the day's money.

- **Party paid supplier** (`direct`): a party gave money straight to one of our suppliers. One entry, and both balances go down. It counts as the party's last payment and clears the oldest dues first. The owner, or a worker who may pay money out.
- **Change the balance** (`change`): what a party owes, or what the shop owes a supplier, goes up or down with a reason, for freight or a small difference. Owner only.

The owner can cancel either. The history keeps both, and the old dues come back with their old age.

**Paid to supplier on a bill.** A customer can pay our supplier for all or part of a new bill, also a walk-in. The bill keeps it as a `direct` adjustment with its `bill_id`. The bill is paid by that much, the shop owes the supplier that much less, and no payment is made, so the drawer, UPI and bank do not change. Anyone who may make a bill may do this. For a walk-in it has no customer, so it can only be undone by cancelling the bill. The printed bill says "Paid" and does not name the supplier.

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
| Cancel a purchase | Owner, nothing sent back from it | Stock out again, and the shop no longer owes it |
| Send items back | Owner. Each item needs its rate first | A purchase return. Stock out, and the shop owes less or gets the money back |

After the month ends only a return is possible, because the bill may already be in the GST return. Returning everything adds up to exactly the goods and their GST. Freight and other charges are not given back. To give them back, change the party's balance. Cancelling a bill undoes them too. *Check: a credit note's time limit under GST is not enforced.*

## Cut sizes

"Other size" is either cut from full sheets, which leave the stock whole, or made to order, which leaves no stock. The leftover is **not** tracked. See HOW-TO if that is wanted.

## The cash drawer

Should be there = what was counted at the last closing + cash in − cash out since. Cash in and out are payments in cash and cash entries. Closing records the count and the difference, and the count is the next day's opening. Cash taken home is an entry of its own, made before closing. The very first closing also asks what was in the drawer at the start. A change made to a closed day shows a note, and the closing itself is not altered.

## Entries: money that is not a bill or a party's payment

In `cash_entries`, each paid by cash, UPI or bank. Never changed: a wrong one is cancelled, stays in the list crossed out, and the right one is added.

| Kind | Who | Notes |
|---|---|---|
| Expense | Anyone, a worker for today only | Tea, freight, printing paper, tools, petrol or other. A worker sees and cancels only their own of the same day |
| Salary | Owner | The advances still open are cut from it, never more than the salary. The rest stays open |
| Advance | Owner | Open until a salary cuts it |
| Family | Owner | Taken out by someone of the family |
| Home | Owner | Cash taken home is still the shop's. Cash at home = taken − brought back, and never goes below 0 |
| Bank | Owner | Cash put in or taken from the bank. One entry, a line on both tabs |

Salaries and advances go to `staff`, which has everyone the shop pays. Workers who sign in are in it by themselves. Entries are not in Reports yet, so "money in and out" there is still only parties and suppliers.

## Today's summary (`src/server/summary.ts`)

Everything that moved on a day, in three tabs: Cash, UPI, Bank. Each line has a box to tick, kept in `day_checks`. A tick belongs to what the line says: when the retail total or the opening balance changes, it has to be ticked again.

- **To close the day, all cash lines must be ticked.** UPI and bank lines can be left. They come back under "From earlier days" until they are ticked, and are in no total there. This starts with the first day closed this way.
- **A cheque** is ticked each day while it is with us, and once more when it has gone to the bank and shows there. "It bounced" cancels the payment, so the party owes it again.
- **Cross entries** are the direct payments to suppliers. They are on the UPI tab to be ticked, and in no total.
- Ticks of a closed day are fixed.

## GST file (`src/server/gst.ts`)

An Excel file in the groups of GSTR-1: registered buyers, large sales to unregistered buyers in other states (above ₹1 lakh, since August 2024), other sales, returns, HSN split into B2B and B2C (since May 2025), and documents issued with the cancelled count. It is for the accountant, not for direct upload. Only for a regular GST registration, not composition.

## Reports (`src/server/reports.ts`, `src/lib/report.ts`)

For the owner only. The dates start at one year up to today. They and Retail or Wholesale apply to sales, profit, top items and top parties. Money follows the dates only. What is owed and the stock lists are always as of today.

- **Sales** are goods before GST, less returns, without freight, other charges and rounding. A return is taken off on the day of the return. Cancelled bills never count. What the bills came to in all is written under the figures, to compare with the Sales page.
- **Quantity** is never added up across units. Sheets are shown as a count and in square feet.
- **Year** is April to March. By day is offered for at most 800 days.
- **Change** compares with the same number of days just before. In a list of days, months or years only whole ones are compared, each with the one before. With nothing before, no percentage is shown.
- **Profit** is the price less the purchase rate kept on the bill's line when it was saved, before other costs. Lines without a rate, or with 0, are left out, and the page says how much of the sales it covers.
- **Who owes** counts from the date of each bill, the oldest cleared first, as under Parties.
- **Will run out** divides the stock by how fast it sold lately and needs 30 days of bills. **Not sold for 90 days** needs 90 days of bills. A break of more than 14 days in the bills starts the count again, so that old bills brought in from other software do not make everything look unsold.
- **Dues brought in as one bill** (`bills.opening_dues`, such as the old door totals) count in what is owed but not in sales, and the page says so.

## Known limits

- Old paper bills are not entered. Start with opening stock and dues.
- A return cannot be cancelled. Sell the item again instead.
- E-invoices and e-way bills are not made.
- Goods that came in before 30 Dec 2026 are not counted in what the shop owes a supplier.
- It needs the internet. A bill being typed is kept, but cannot be saved without it.
