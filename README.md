# OurShare – Functional Prototype (CS409 Part B)

OurShare helps roommates record shared purchases, split costs, track repayments, and keep a record of who owns what share of shared items, so that items can be bought out or sold when someone moves out.

This is a frontend-only prototype for the heuristic evaluation. It uses React, TypeScript, React Router, and Vite. There is no backend or database yet: all data is stored in the browser's `localStorage`, starting from a fictional demo household.

## Run

```bash
npm install
npm run dev
```

Then open http://localhost:5173 (Vite opens it automatically).

If `npm run dev` reports "Cannot find native binding", delete `node_modules` and `package-lock.json`, then run `npm install` again.

## Demo data

| Item | Value |
|---|---|
| Household | Apt 4B (Alex, Jordan, Sam) |
| Demo account | `alex@example.com`, any password (or click it on the sign-in page) |
| Other roommates | `jordan@example.com`, `sam@example.com`, any password |
| Invite code | `APT4B-7Q2` |

One account is signed in at a time. To act as another roommate, sign out on the Household page and sign in with that roommate's email.

**Household → Reset demo data** restores the original data. Reset before each demo or evaluation session.

## Implemented features

### 1. Create a household
- Sign in with email and password; an unknown email shows an error message.
- Create an account (name, email, password, confirm password) with field-level validation.
- After registering, join a household with an invite code, or create a new household.
- Household page: list of roommates, invite code with a Copy button, invitations by email (recorded in the list; no email is sent), Sign out.

### 2. Add a purchase or expense
- Choose **Shared item** (furniture, appliances; ownership shares are recorded) or **Daily expense** (bills, supplies; only payment records).
- Enter name, category, total amount, date, who paid, and who shares the cost.
- Split **equally**, **by amount**, or **by percentage**. Switching to amount or percentage pre-fills an equal split.
- Live validation: remaining amount to assign, percentage total, and a list of missing fields when saving is attempted.
- "Review before saving" panel: each person's part of the cost, the repayments the purchase creates, and (for items) the resulting ownership bar.

### 3. View shared items and expenses
- Items & expenses page with two tabs. Item cards show price, payer, an ownership bar with percentages, and repayment status.
- Detail page: ownership table, purchase details, payments for this purchase, and a history timeline.

### 4. Record repayments
- Each repayment has three states: **Not paid → Sent · awaiting confirmation → Received**.
- Only the payer can mark a repayment as sent; only the receiver can confirm it as received.
- A repayment marked as sent stays in the receiver's Home "To do" list until the receiver confirms it.
- Payments page with tabs: Involving me, You owe, Owed to you, Whole household. Completed payments are in a collapsible section.
- Home page shows totals for "You owe", "Owed to you", and the number of confirmations needed. Amounts are listed per purchase and are not offset against each other.

### 5. Transfer or sell an item
- **One roommate buys a share**: choose whose share is sold, the buyer, and the agreed current value of the whole item. The app calculates value × seller's share and shows ownership after the change.
- **Sell the whole item**: enter the sale price and who received the money. The app calculates each owner's part of the proceeds.
- The proposal is sent for confirmation. The roommates involved (buyer and seller, or all owners for a sale) must confirm before records change. Anyone involved can decline.
- After confirmation, ownership is updated (or the item is marked as sold) and the resulting payments are added to the Payments list.
- Only one pending change per item is allowed at a time.

### 6. Settle up when moving out
- Move-out checklist for any roommate, with three steps and progress indicators:
  1. Open payments involving that roommate, with Mark as sent / Confirm received actions.
  2. Shared items the roommate partly owns, each with **Arrange buyout** or **Sell item**, and the status of pending changes.
  3. Totals to pay and to receive, listed separately and not offset. Amounts from changes still awaiting confirmation are shown in italics.

### Layout
- Responsive: sidebar navigation on desktop, bottom navigation on phone widths.
- Toast messages confirm each action.

## Prototype limitations
- No backend, database, or real authentication: passwords are not checked, and data exists only in the current browser.
- Invitations by email are only recorded; no email is sent.
- Creating a new household replaces the demo data in this browser.

## Project structure

```
src/
  types.ts        data model (money stored in cents)
  logic.ts        split, ownership, and transfer calculations
  store.tsx       state (React context + reducer), seed data, localStorage
  components/     Layout, share bar, status chips, toasts
  pages/          Auth, Dashboard, AddRecord, Records, RecordDetail,
                  Transfer, Payments, MoveOut, Household
```
