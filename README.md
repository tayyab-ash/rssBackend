# ZenFeed backend

Express API for ZenFeed, with data in MongoDB. The frontend is in [rssnewsapp](https://github.com/tayyab-ash/rssnewsapp) and the feed fetcher in [rssScrapper](https://github.com/tayyab-ash/rssScrapper).

## Setup

You need Node 24.15 or later (or 22.22.2 and up in version 22) and MongoDB running locally.

```bash
npm install
cp .env.example .env
```

Open `.env` and set `JWT_SECRET`. The file shows the command that generates one. Then add the starter sites and categories, and start the server:

```bash
npm run seed
npm run dev
```

The API runs on http://localhost:3000. `npm run seed` only fills empty collections, so it is safe to run again.

## Scripts

- `npm run dev`: start with automatic restarts
- `npm start`: start
- `npm run seed`: add starter sites, categories and the folder list
