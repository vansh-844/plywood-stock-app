# Bringing in the earlier software's data

The shop's earlier software kept everything in one Access 97 file, `compact.mdb`. `convert.mjs` reads a **copy** of it on a computer. `load.ts` puts the result into one shop, whole or not at all, and compares it with the old file before it saves. **The data itself never goes into this repository.**

```
npm i --no-save mdb-reader
node scripts/old-software/convert.mjs copy/compact.mdb SHOP-ID STATE-CODE /somewhere/private/old.json.gz
DATABASE_ADMIN_URL=… npx tsx --conditions=react-server scripts/old-software/load.ts load /somewhere/private/old.json.gz dry
```

- `load` keeps the shop's own records. Run again, or with a newer copy, it replaces the earlier import. It refuses if the app's own records already use an old one, such as a return against an old bill.
- `replace` first removes **all** items, parties, bills, purchases, payments and stock of the shop, and starts its numbers again at 1.
- `undo` takes the import out.
- `dry` at the end does all of it and saves nothing.

**How to know an imported record:** its id is a version 5 uuid (the app's own are version 4), and it was made by the user "Old software", who cannot sign in. Numbers are the old ones: `OLD/4541`, `CN/OLD/…`, `P/OLD/…`, `PR/OLD/…`, `R/OLD/…`, `PV/OLD/…`. They have the year `old`, so the app's own numbers are not touched.

| In the old file | Here |
|---|---|
| `item.srate1`: what the rate is multiplied by | Sheets and doors with a size: the square feet. Others: the rate of one piece is rate × srate1 |
| `item.unit2_md` → `loc` | The item's type |
| `item.rate_unit` 9: made-to-size doors | Left out, except one on an ordinary bill |
| `inv_mas` S, P, SR, PR | Bills, purchases, both returns. `damt1` is GST, `freight` a line of its own |
| `inv_mas` SD: door bills | Left out. Their amount is one bill for each party, `OLD/DOORS/…`, so what they owe is right |
| `inv_trans` CN: materials used for doors | One stock correction for each item |
| `vchr` CR, CP | Money received and paid. The way it was paid is read from the narration, else cash. The narration is the note |
| `account.disc1`, `disc2` | Payment days, credit limit. 0 or empty: the shop's usual ones |
| `account.dc1`: D or C | Customer or supplier. Both, if it bought and sold |
| Marked deleted | Left out. A deleted party stays, since bills use it |

**Returns.** The app ties a return to its bill, the old software did not. The converter looks for the party's bill with that item. Goods from before the file starts have none, so they get a stand-in, `OLD/BEFORE/…`, dated the day before, and the opening balance and opening stock are changed by the same. Both end as they were.

**Not in the old file:** GST numbers, HSN codes, each item's GST rate (0 here), a price list (the last sale's rate is used, 0 if never sold), and whether a bill was retail or wholesale.
