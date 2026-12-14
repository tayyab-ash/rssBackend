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

The API runs on http://localhost:3000. `npm run seed` only adds what is missing, so it is safe to run again.

To add or edit sites and categories, create an account, then make it an admin:

```bash
npm run make-admin -- you@example.com
```

## Scripts

- `npm run dev`: start, restarting on file changes
- `npm start`: start
- `npm test`: API tests (needs MongoDB; uses a throwaway database)
- `npm run seed`: add starter categories and sites
- `npm run make-admin -- <email>`: give an account admin rights

## API

Send JSON. Endpoints marked 🔒 need `Authorization: Bearer <token>`; 🛡️ also need an admin account.

| Method | Path | Does |
|---|---|---|
| POST | `/api/auth/signup` | Create an account: `firstName`, `lastName`, `email`, `password` (8+ characters). Returns `{ token, user }` |
| POST | `/api/auth/login` | `email`, `password`. Returns `{ token, user }` |
| GET | `/api/auth/me` 🔒 | The logged-in user |
| GET | `/api/categories` | All categories |
| POST | `/api/categories` 🛡️ | Add a category: `key`, `name`, `imageUrl` |
| GET | `/api/sites?category=<key>` | Sites, optionally in one category |
| POST | `/api/sites` 🛡️ | Add a site: `category` (ID), `title`, `description`, `siteUrl`, `iconUrl`, `feedUrl` |
| PATCH | `/api/sites/:id` 🛡️ | Change any of those fields |
| DELETE | `/api/sites/:id` 🛡️ | Remove a site, and every follow of it |
| GET | `/api/folders` 🔒 | Your folders, each with the sites followed in it |
| POST | `/api/folders` 🔒 | Create a folder: `name` |
| PATCH | `/api/folders/:id` 🔒 | Rename: `name` |
| DELETE | `/api/folders/:id` 🔒 | Delete a folder and unfollow its sites |
| POST | `/api/folders/:id/sites` 🔒 | Follow a site in this folder: `siteId` |
| DELETE | `/api/folders/:id/sites/:siteId` 🔒 | Unfollow |
| GET | `/api/feed/fetchrss` | All stored articles (temporary; replaced in Phase 3) |

Errors always have this shape, with `details` listing field problems when there are any:

```json
{ "error": { "code": "validation_failed", "message": "…", "details": [{ "field": "email", "message": "…" }] } }
```

Login and signup allow 20 attempts per 15 minutes from one address.
