# Screens and words

The people using this are busy, standing at a counter, often on a phone. Some do not read English easily.

## Rules for a screen

- One main button, blue, at the bottom. On a phone it stays above the menu (`.bar`).
- Five places only: Bill, Customers, Payments, Stock, Today. Today is for the owner. Everything else is reached from one of them.
- New bill is "search and go": type, Enter, count, Enter. It must work without a mouse on the laptop and with one thumb on a phone.
- Show the effect before saving: what they will owe, change to give back, stock left.
- Say what is wrong next to where it is wrong, and what to do. Never clear what was typed.
- Ask "are you sure" only for things that are hard to undo. Everything else can be cancelled later.
- Buttons and rows are at least 44 px high. Body text is 17 px.
- Orange is for warnings and money going out. Never use colour alone, always a word too.
- Check at 390 px and 1280 px wide.

- The super admin's pages (`/admin`) have no bottom menu. Inside a shop they see the shop's own screens, with "← All shops" at the top.

## Words

Use the shop's words, short and plain: "owes", "came in", "running low", "on credit", "give back". Avoid accounting and computer words such as ledger, receivable, invoice void, sync, submit or invalid. A button says what it does: "Save return, ₹1,964". Sentence case. No jokes and no exclamation marks.

## Looks

Colours and sizes are in `src/app/globals.css`. Use its classes (`btn`, `btn-main`, `card`, `list`, `row`, `field`, `chip`, `tag`, `warn`, `good`) before writing new styles. The font is Hind, for both English and Hindi names.

## Shared parts (`src/ui/`)

| Part | For |
|---|---|
| `Combo` | Search box with a list. `ItemPicker` and `PersonPicker` are built on it |
| `Num`, `Rupees`, `Discount`, `Methods` | Number boxes. Text type, so scrolling never changes a number |
| `Dialog`, `ReasonDialog` | A box over the page, and one that asks why |
| `Field`, `Problem`, `Head`, `Tile`, `Empty` | Labels, errors, page titles, figures, empty lists |
| `call`, `useCall` | Saving, with the busy state and the error |
| `useStored` | Typing that survives a closed tab |
| `Print`, `Send` | A PDF to the printer or to WhatsApp |
