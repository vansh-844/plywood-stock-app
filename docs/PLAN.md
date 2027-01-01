# Build plan: first version

27 December 2026. Covers everything in Part 1 of the feature list: features 1 to 26, plus 49, 50 and 51. Parts 2 and 3 are not in this build.

## Order of work

| Step | What gets built | Features | Done when |
|---|---|---|---|
| 1. Base | Project, database tables, separation between businesses, logins, one safe way to save | 20, 22, 49 | One business cannot read or change another's records, even if app code has a mistake |
| 2. Rules | GST and rounding, bill numbers, discounts, stock, balances, ageing. No screens yet | 1 to 7, 10 to 13, 16 to 19, 21, 50, 51 | Automatic tests pass, including two workers selling the last sheets at the same moment |
| 3. Selling | New bill ("Search and go"), hold, owner's OK, bill list, bill page, print, send, return, cancel | 1 to 8, 14, 21 | A sale can be made on a phone and by keyboard on a laptop |
| 4. Customers and payments | Customer list with dues by age, account page, take payment, many payments at once, money paid out, statement, suppliers | 15 to 19, 50, 51 | Balances match the history after every kind of change |
| 5. Stock | Product list, sizes, search, goods in, count corrections, low stock | 9 to 14 | Stock always equals the sum of its history |
| 6. Owner | Today, closing the drawer, change history, GST file, people and limits, shop details, opening stock and balances | 20 to 24, 26 | The owner can start a new shop from an empty database |
| 7. Safety | Backup and restore scripts, check of the books, hosting files | 25 | A backup is restored into an empty database and matches |
| 8. Checks | Full test run in a real browser at phone and laptop sizes, then the guide files for future agents | all | Everything passes |

## Feature by feature

| # | Feature | How it is built |
|---|---|---|
| 1 | GST bill | PDF with every field in Rule 46. CGST and SGST within the state, IGST outside it |
| 2 | Automatic bill numbers | `26-27/1`, `26-27/2`. The number is given inside the same save as the bill, so none is skipped or repeated |
| 3 | Square foot or piece | Pick size and count, the app does the area. Works for feet and inches |
| 4 | Discounts | Taken out on 30 Dec 2026, see RULES.md. Before that: per line and on the whole bill, before tax. Lowering a rate counts as a discount too |
| 5 | Full, part or no payment | Cash, UPI, bank, cheque in any mix. The rest goes on the customer's account |
| 6 | Returns | Credit note linked to the bill, with its own number series |
| 7 | Cancel, never delete | The app's database login has no right to delete a bill |
| 8 | Print or send | One PDF used for both. The phone's own share button sends it to WhatsApp |
| 9 | Product list | One product, many sizes, each size with its own count |
| 10 | Live stock | Every change is a line in the stock history |
| 11 | Goods received | Workers enter counts, the owner adds cost |
| 12 | Count corrections | Type the real count and a reason |
| 13 | Low stock list | A level for each size |
| 14 | Quick search | "18 ply" works, and so do shop words such as sunmica |
| 15 | Customer accounts | Told apart by phone number, so two people can share a name |
| 16 | Record a payment | With note and numbered receipt |
| 17 | Statement | PDF for any dates, with a running balance |
| 18 | Who owes, and for how long | 0 to 30, 31 to 60, 61 to 90, over 90 days. Payments clear the oldest bill first |
| 19 | Credit limit | Stops the bill until the owner allows it. Payment days only show who is late (changed on 30 Dec 2026, see RULES.md) |
| 20 | Separate logins | A super admin creates shops and can work in all of them (added on 29 Dec 2026). Owner uses phone number and password. Workers tap their name and type a PIN, but only on a phone or laptop the owner has allowed |
| 21 | Owner approval | PIN on the spot, or Allow and Deny on the Today page |
| 22 | Change history | Can be added to, never edited |
| 23 | Today page | Sales, collections, new credit, cash that should be in the drawer, closing count |
| 24 | Monthly GST file | Excel file in the same groups as GSTR-1 |
| 25 | Backup | A copy to Google Cloud Storage at each release and by hand, with a tested restore. The owner chose no timer on 28 Dec 2026, so daily automatic backups come only from Supabase's Pro plan |
| 26 | Opening stock and balances | Type them in, or upload a sheet. Nothing is saved until every row is right |
| 49 | Separate data per business | Row-level security in the database, plus links that cannot cross businesses |
| 50 | Many payments at once | All lines save together, or none do and the wrong line is marked |
| 51 | Payments you made | To suppliers or back to customers |

Added on 30 December 2026, from what the shop's old software did: the party's balance on the bill, freight and another charge, the last price a party paid, a party paying a supplier directly, and changing a balance without money. See RULES.md.

Added on 31 December 2026: the owner's Reports page, where the owner now lands, with eight reports: sales, quantity, top items, top parties, profit on goods, who owes, money in and out, and stock to act on. See RULES.md.

Added on 2 January 2027, from the paper the shop fills in each day: Today's summary with Cash, UPI and Bank to tick before closing the day, entries for expenses, salaries, advances, family, home and bank, Add expense for workers on Sales, and Paid to supplier on a bill. Decided by the owner: one Today page, never seen by workers; three tabs with boxes; nothing asked about what stays in the drawer. A monthly view is not built.

## Defaults chosen while building, not the owner's decisions

| Question | Built as | Cost to change later |
|---|---|---|
| Language | TypeScript with Next.js | High. Say early if Python is wanted |
| GST type | Regular | Small |
| Prices | Before tax | Small |
| Leftover cut pieces | Not tracked. A cut size can be taken from a full sheet, which leaves stock | Medium. Stock is already kept per size, which is what leftovers would need |
| Worker limits | Set for each worker | None, it is a setting |
| Freight | No GST on it, and not given back on a return | Small |
| Last price | Shown with a button, not filled in by itself | Small |
| Ticking before closing | All cash must be ticked. UPI and bank can wait for the next day | Small |
| Salaries, family, home and bank entries | Owner only | Small |
| Paid to supplier on a bill | Anyone who can make a bill | Small |
| Money paid out | Owner only | None, it is a setting for each worker |
| Businesses | One shared database | High, but it is the agreed proposal |

## Needed from the owner later

1. Google Cloud and Supabase accounts, which cost money each month. Nothing is opened until you agree.
2. The accountant's check of the bill format, rounding and GST file before real use.
