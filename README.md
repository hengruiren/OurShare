# OurShare

OurShare helps roommates record shared purchases, split costs, track repayments, and keep ownership shares for shared belongings. The existing React interface is backed by an Express REST API, password authentication, and a server-side PostgreSQL database.

## Run locally

Requires Node.js 24 or newer.

```bash
npm ci
npm run dev
```

Open http://localhost:5173, or the address Vite prints if that port is occupied. The command starts both the API on port 3001 and the React frontend. Keep the terminal open; press Control+C to stop both. You can also run `npm run dev:server` and `npm run dev:client` in separate terminals.

Local development uses PGlite, an embedded PostgreSQL engine running inside the Node.js server. It saves its database files to `.data/postgres`; it does not save business data in the browser. Browser refreshes and server restarts preserve records. Run one API process per PGlite data directory.

Copy `.env.example` to `.env` to configure the API port, data directory, and demo mode. Leave `DATABASE_URL` empty for the built-in local database. `API_TARGET` can override the frontend's API proxy destination. Restart the dev command after changing configuration.

## Demo accounts

| Account | Email | Password |
|---|---|---|
| Alex | alex@example.com | OurShareDemo2026! |
| Jordan | jordan@example.com | OurShareDemo2026! |
| Sam | sam@example.com | OurShareDemo2026! |

Click Alex on the sign-in page for a shortcut that uses these credentials. Other passwords are rejected. The demo household is Apt 4B; its invite code is `APT4B-7Q2`.

Each tab stores its own session token in `sessionStorage`, so one tab can stay signed in as Alex while another signs in as Jordan. New tabs can sign in independently. When a tab is restored or duplicated, the app exchanges its stored token for a separate session before displaying account data. Signing out or switching accounts in that tab does not sign out the source tab. Household data is fetched from the API every two seconds and when the window receives focus. The API revokes the current session on sign-out. Different browsers and devices can share a household when connected to the same running server.

Demo accounts can use **Household → Reset demo data** to reset only the shared demo household. This affects all users viewing that demo household. Real households have no demo reset action. Demo mode is enabled in development and disabled when `NODE_ENV=production`.

Data from the earlier browser-only prototype remains under its old browser storage keys, but is not automatically imported. Existing prototype accounts did not have stored passwords; create real accounts or use the demo accounts above.

## Standalone PostgreSQL

Set `DATABASE_URL` to connect the same backend to a separate PostgreSQL server instead of PGlite. All schema creation and business queries use the same PostgreSQL SQL and parameterized statements. The configured database must already exist; tables are initialized automatically without dropping existing data.

An optional local PostgreSQL service is included:

```bash
docker compose up -d database
DATABASE_URL=postgresql://ourshare:ourshare@127.0.0.1:5432/ourshare npm run dev
```

The Compose username and password are local development examples. Use your hosting provider's credentials for a hosted database. Switching `DATABASE_URL` selects a different database; it does not move data between databases.

## Features

- Register with a name, unique email and password; create a household or join one with an invite code.
- View roommates, copy an invite code, and record an invitation by email. Invitations are persisted and removed when the matching account joins. Email delivery is not connected; share the code with the roommate.
- Add shared items or daily expenses. Split equally, by amount, or by percentage, with a live preview and validation. Amount and percentage modes automatically calculate the remaining person's share; with three people, enter two shares and the last is calculated. Editing the automatic field makes another person's share automatic. Over-allocation is reported without creating negative shares.
- View purchase details, ownership proportions, repayments and history. Items and expenses are grouped into Unsettled, Settled and Cancelled sections, with unsettled records first. Settlement includes purchase repayments, buyout and sale payments, and pending transfer confirmations. Sent payments remain unsettled until received. Repaying a purchase does not change ownership.
- Mark repayments as sent, then have the receiver confirm. The backend checks the current actor and allowed status transition. Payments happen outside OurShare.
- Propose buying someone's entire share or selling an item. Only involved members can approve or decline; ownership and new payments update atomically after all confirmations.
- Cancel an active item as its original payer, provided no repayment is sent or received and no buyout or sale is pending or completed. Cancellation removes unpaid debts and ownership while keeping purchase details and history.
- Review the move-out checklist, including open payments, shared items, pending changes and separate totals to pay and receive. Debts are not automatically offset.
- Use the desktop sidebar or phone navigation. Home shows balances, confirmations, recent activity and roommates, without the former Quick actions section.

## API

All business endpoints require `Authorization: Bearer <session-token>`. The token identifies the actor; request bodies cannot choose who is acting. Responses never contain password hashes. Mutation responses include the updated household state and a revision number, allowing the UI to ignore older polling responses.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | Check API and database availability |
| GET | /api/config | Read public demo-mode configuration |
| POST | /api/auth/register | Register an account and create a session |
| POST | /api/auth/login | Verify credentials and create a session |
| POST | /api/auth/session | Create a separate session for a restored or duplicated tab |
| DELETE | /api/auth/session | Revoke the current session |
| GET | /api/session | Fetch the current account's household state |
| POST | /api/households | Create a household for an account without one |
| POST | /api/household-memberships | Join using an invite code |
| GET | /api/household | Fetch household details and members |
| POST | /api/household/invitations | Record an email invitation |
| GET, POST | /api/records | List or create purchases and expenses |
| GET, PATCH | /api/records/:id | Read or cancel a purchase |
| GET | /api/payments | List household repayment records |
| PATCH | /api/payments/:id | Mark sent, confirm received, or reject receipt |
| GET, POST | /api/transfers | List or propose buyouts and sales |
| PUT | /api/transfers/:id/approval | Confirm or decline as the current user |
| POST | /api/demo/reset | Reset demo records as a demo account |

Amounts are integer cents. The server validates membership, amounts, split totals, dates, ownership, approvals and payment transitions. It calculates ownership and compensation from saved records, rather than accepting client-calculated payouts. Household writes acquire a PostgreSQL row lock inside a transaction, so concurrent confirmations do not generate duplicate payments. Accounts use salted scrypt password hashes; sessions use random expiring tokens whose hashes are stored in the database. Authentication endpoints are rate limited.

Database tables are `users`, `sessions`, `households`, `memberships`, `invitations`, `purchases`, `obligations`, `transfers`, and `activity`. Structured purchase and transfer fields use JSONB within household-scoped rows; foreign keys link debts and transfers to their purchase records.

## Build and serve

```bash
npm run build
npm start
```

Open http://127.0.0.1:3001. Express serves both `dist/` and `/api`, including direct navigation to React routes. For hosting, configure `HOST=0.0.0.0`, `PORT`, `NODE_ENV=production` and `DATABASE_URL` in the host environment. A public deployment should use HTTPS. Hosting and public deployment are separate from this local implementation.

`npm run preview` previews only the built frontend; use `npm start` to run the complete built app.

## Validate

```bash
npm test
npm run build
```

API tests use a temporary on-disk PGlite database and HTTP server. They cover authentication, household separation, invitations, server-side validation, payment permissions, cancellation, buyout and sale confirmations, duplicate confirmations, integer-cent allocation, demo reset isolation, session revocation and persistence across database restarts.

Set `TEST_DATABASE_URL` to a dedicated empty test PostgreSQL database to run the same integration tests against a standalone instance. Never use a database with real records for this test suite.

## Structure

```text
src/                 React pages, components, API client and presentation logic
server/app.mjs       Express routes and authentication middleware
server/service.mjs   Validated purchase, payment and transfer operations
server/auth.mjs      Password hashing and server-side sessions
server/db.mjs        PostgreSQL / PGlite connection and transactions
server/schema.sql    Database schema and indexes
server/seed.mjs      Fictional demo household
server/app.test.mjs  HTTP and database integration tests
scripts/dev.mjs      Frontend and API development launcher
DEMO_SCRIPT.md       Classroom demonstration and evaluator tasks
```

Implementation references: [Express](https://expressjs.com/en/5x/api/), [node-postgres transactions](https://node-postgres.com/features/transactions), [PGlite persistence](https://pglite.dev/docs/), and [Node.js crypto](https://nodejs.org/api/crypto.html).
