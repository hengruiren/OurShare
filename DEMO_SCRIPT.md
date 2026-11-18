# OurShare Prototype – Demo Script

About 5 minutes, followed by evaluators using the prototype. **Do** = what to click. **Say** = what to say.

## Before the session

1. Run `npm run dev` and open http://localhost:5173 in a browser window.
2. Sign in as Alex, open **Household → Reset demo data → Reset**. This returns to the sign-in page with the original data.
3. In Zoom, share only the browser window.

---

## 1. Introduction (30 s)

**Say:** "Our app is OurShare. When roommates buy things together, splitting the cost is only part of the problem. After everyone pays back, the sofa or microwave still belongs to several people. When someone moves out, they need to know who owns what share and how much to pay or receive. OurShare keeps payment records and ownership shares together."

## 2. Sign in and Home (30 s)

**Do:** Click the demo account **Alex**.

**Say:** "Each roommate signs in to their own account. We are Alex, in a household called Apt 4B with Jordan and Sam."

**Do:** Point to the three summary cards and the To do list.

**Say:** "Home shows what Alex owes, $54.15, and what Alex is owed, $190. The To do list shows what needs Alex's action: Sam says he sent $150 for the sofa, and Alex still owes Jordan $45 for the microwave. Payments shows the net unpaid balance with each roommate. Each roommate row has a Transfer all or Request button that merges only your bills with that roommate into one remaining payment, while keeping the original records for reference. Sent payments still need receipt confirmation and are excluded from further offsetting."

## 3. Add a shared item (1 min)

**Do:** Click **Add purchase**. Keep **Shared item** selected.

**Do:** Name: `Desk lamp`. Total: `90`. Paid by: Alex. Under **Shared by**, click **Jordan** to remove him.

**Say:** "We can choose a shared item, which keeps ownership shares, or a daily expense, which only needs payment records."

**Do:** Click **By percentage**. Change Alex from 50 to `60`.

**Say:** "The form calculates the remaining share while we type. Setting Alex to 60% automatically changes Sam to 40%, so the total stays at 100%."

**Do:** Point to Sam's automatically calculated `40`.

**Say:** "Before saving, the review panel shows each person's part of the cost, Alex $54 and Sam $36, the repayment this creates, Sam pays Alex $36, and the ownership after saving: 60% Alex, 40% Sam."

**Do:** Click **Save shared item**.

## 4. View shared items (30 s)

**Do:** Click **Items & expenses**, then the **Sofa** card.

**Say:** "Each item shows its ownership bar and repayment status. The sofa cost $450, split three ways. Jordan has repaid Alex, and Sam's payment is waiting for Alex's confirmation. Even after repayments, each person still owns one third."

## 5. Record repayments (45 s)

**Do:** Click **Payments**. On **Alex → Jordan, Microwave $45.00**, click **Mark as sent**.

**Say:** "Payments happen outside the app, in cash or a payment app. Alex marks this one as sent. It now shows 'Sent · awaiting confirmation' until Jordan confirms it from his account."

**Do:** Under **To receive**, on **Sam → Alex, Sofa $150.00**, click **Confirm received**.

**Say:** "Only the person who receives the money can confirm it. Until then, it stays on their Home page."

## 6. Sell an item (1 min)

**Do:** Click **Items & expenses → Dining table → Sell the item**. Sale price: `80`. Keep Alex as the person who receives the money.

**Say:** "Alex and Sam each own half of the dining table. They sell it for $80. The app shows the calculation: each owner gets $80 times 50%, which is $40. Alex received the money, so Alex pays Sam $40."

**Do:** Click **Send for confirmation**.

**Say:** "Records do not change until everyone involved confirms. Now we sign in as Sam."

**Do:** Click **Household → Sign out**. Sign in with `sam@example.com` and password `OurShareDemo2026!`.

**Do:** In To do, on **Confirm change to Dining table**, click **Review**, then **Confirm change**.

**Say:** "After Sam confirms, the table is marked as sold, and a $40 payment from Alex to Sam is added."

## 7. Move-out checklist (45 s)

**Do:** Click **Move-out** (Sam is selected).

**Say:** "Suppose Sam is moving out. Step 1 lists his open payments. Step 2 lists the items he still partly owns: 40% of the desk lamp, one third of the sofa, and 25% of the vacuum. For each one, another roommate can buy his whole share, or the owners can sell the item. Step 3 lists the totals separately: Sam pays $86 and receives $49.15."

## 8. Household and handover (20 s)

**Do:** Click **Household** (top right).

**Say:** "New roommates create an account and join with this invite code. That covers our main interactions. We will now give you mouse control."

**Do:** Click **Reset demo data → Reset** before giving control.

---

## Tasks for evaluators

Read these aloud or paste them into the Zoom chat. The demo account is `alex@example.com`; other roommates are `jordan@example.com` and `sam@example.com`. Use password `OurShareDemo2026!` for all three demo accounts.

1. As Alex, add a $45 internet bill for December, paid by Alex, split equally among all three roommates.
2. As Alex, record that you paid Jordan back for the microwave. Then sign in as Jordan and confirm it.
3. As Jordan, use the move-out checklist to have Alex buy Jordan's share of the sofa at an agreed value of $300. Then sign in as Alex and confirm it.
4. Find out how much Sam still owes in total and to whom.

Ask evaluators to say what they expect before each click, and note where they hesitate.
