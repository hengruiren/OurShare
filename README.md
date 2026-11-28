# OurShare

OurShare is a web app for roommates to manage shared expenses and belongings. Users can create or join a household, split purchases equally or by amount or percentage, track repayments, offset balances with each roommate, and see who owns each share of an item. It also supports buying out a roommate's share, selling shared items, and reviewing payments before moving out.

The app uses React, TypeScript, and Vite for the frontend, an Express REST API for the backend, and PostgreSQL for data storage. Local development uses PGlite, an embedded PostgreSQL database saved on the server's disk.

## Live website

[Open OurShare](https://ourshare.3-20-17-6.sslip.io)

Create an account to try the hosted app. The demo accounts listed below are available only when running locally.

## Run locally

Requires **Node.js 24 or newer**.

```bash
git clone https://github.com/hengruiren/OurShare.git
cd OurShare
npm ci
npm run dev
```

If you already have the project, run the last two commands from the `OurShare` folder.

Open [http://localhost:5173](http://localhost:5173), or the address printed in the terminal if that port is occupied. This command starts both the frontend and backend. Keep the terminal open, and press **Control+C** to stop the app.

The local database is created automatically in `.data/postgres`. Your records remain saved after restarting the app.

### Try the app

Create an account and start a household, or use a demo account:

- `alex@example.com`
- `jordan@example.com`
- `sam@example.com`

All three demo accounts use the password **`OurShareDemo2026!`**. You can also click **Alex** on the sign-in page. The demo household's invite code is `APT4B-7Q2`.

Open a second browser tab to sign in as another roommate and try the repayment confirmation flow.

### Run the built app

```bash
npm run build
npm start
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001).
