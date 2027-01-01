# Screens and words

The people using this are busy, standing at a counter, often on a phone. Some do not read English easily.

## Rules for a screen

- One main button, black, at the bottom. On a phone it stays above the menu (`.bar`). When money goes out it is orange.
- Six places only: Sales, Purchase, Parties, Payments, Stock, Reports. Reports is for the owner, who lands on it. Today is a tab on it, and requests that wait for an OK are on top of both. Workers land on Sales, where Add expense is their way to write money that went out. Everything else is reached from one of them. They are at the bottom of a phone, and on the left of a laptop.
- Sales and Purchase show today's list first. Making a new one is a page of its own, without the list.
- New bill asks Retail or Wholesale, then is one page in the order people work: party, items, driver, extras. It must work without a mouse on the laptop (party, Enter, item, Enter, count, Enter, Enter on an empty item box goes to the driver, then to Save) and with one thumb on a phone.
- Leaving New bill clears all of it, retail or wholesale too. With items on it, it asks first: stay, hold it for later, or leave and clear (`useLeave`). A held bill that was not changed does not ask.
- After a bill is saved: Print with rate, Print without rate, New bill, Close.
- Show the effect before saving: what they will owe, change to give back, stock left. On New bill credit is already chosen, so how they pay is one quiet line next to Save, with a Change button.
- Say what is wrong next to where it is wrong, and what to do. Never clear what was typed.
- Today's summary is a list to tick: the box is the first thing on a line and shows at once, the save goes on behind it. Touching the name opens what can be done with that line.
- Ask "are you sure" only for things that are hard to undo. Everything else can be cancelled later. Ask with `Confirm`, not with the browser's own box.
- While data is on the way, show the page itself: titles, labels and buttons with their real words, and grey shapes only where data will be, in the same places and sizes so nothing jumps. No spinners, no "Loading". Buttons that need the data look switched off. What a worker may not see has no shape either (`owner-only`, `pay-out-only`). When a list changes, the old rows stay, paler, until the new ones are here.
- Long lists come in parts while scrolling. The back button returns to the same place in them.
- Buttons and rows are at least 44 px high. Body text is 16 px, and nothing is smaller than 13 px.
- Charts are bars (`Bars`), one scale, green, with orange for money out. The figures of a bar show above the chart when it is pointed at or touched, and the same figures are in a list under it. Amounts in reports are whole rupees.
- Orange is for warnings and money going out. Never use colour alone, always a word too.
- Check at 390 px and 1280 px wide.

- The super admin's pages (`/admin`) have no menu, only a black bar on top. Inside a shop they see the shop's own screens, with "All shops" at the top.

## Words

Use the shop's words, short and plain: "owes", "came in", "running low", "on credit", "give back". Avoid accounting and computer words such as ledger, receivable, invoice void, sync, submit or invalid. A button says what it does: "Save return, ₹1,964". Sentence case. No jokes and no exclamation marks.

## Looks

Colours and sizes are in `src/app/globals.css`. Use its classes (`btn`, `btn-main`, `list`, `row`, `panel`, `field`, `chip`, `opt`, `seg`, `tag`, `note`) before writing new styles. Pages are white. Lists have lines, not boxes, and a picture in front of each row. One number that matters goes on a grey `panel` in large type. Boxes to type in are grey on white and white on grey, which `--fill` takes care of.

The fonts are Figtree for English and Anek Devanagari for names typed in Hindi, both in `src/fonts`. Printed bills use Hind, in `assets/fonts`.

## Shared parts (`src/ui/`)

| Part | For |
|---|---|
| `Icon`, `Pic`, `Avatar` | Line pictures, a picture on a tile, and the letters of a name on a colour. Always next to words |
| `Combo` | Search box with a list. `ItemPicker` and `PersonPicker` are built on it |
| `Num`, `Rupees`, `GstBox`, `Stepper`, `Methods` | Number boxes, one with minus and plus, and the ways to pay. Text type, so scrolling never changes a number |
| `Dialog`, `Confirm`, `ReasonDialog` | A box over the page (a sheet from the bottom on a phone), one that asks if you are sure, and one that asks why |
| `Field`, `Problem`, `Note`, `Head`, `H2`, `Words`, `Tile`, `More`, `Empty` | Labels, errors, messages, titles, the words of a row, figures, parts that open, empty lists |
| `Finder`, `DayButtons`, `Chips`, `Pages` | A list by day with search, and the choices above it |
| `DeliveryFields`, `ReturnList` | Delivery and driver, and the two lists of returns |
| `SearchBox`, `Finish` | The large box on top of a list, and the screen after a save |
| `Bones` and the other parts of `skeleton.tsx` | The grey shapes of a page before its data. They wait 0.12 s, so a quick page does not flash |
| `UpTitle` | A title whose way back is the page above, for skeletons that do not know the id |
| `LazyRows`, `Below`, `useKept` | Rows drawn as they are scrolled to, and the same place after the back button |
| `Bars` | Bars for each day, month or year, one or two side by side |
| `Front` | Where people sign in |
| `call`, `useCall` | Saving, with the busy state and the error |
| `useStored` | Typing that survives a closed tab. Used by Payments, not by New bill |
| `useLeave` | Asks before a page with something typed on it is left: links, the back button, closing the tab |
| `Print`, `Send` | A PDF to the printer or to WhatsApp |
