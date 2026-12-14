# ZenFeed backend

Express API for ZenFeed, with data in MongoDB. It also reads the news feeds. The frontend is in [rssnewsapp](https://github.com/tayyab-ash/rssnewsapp).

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

The API runs on http://localhost:3000. It reads every feed when it starts and every `FETCH_INTERVAL_MINUTES` (30) after that, and deletes articles older than `ARTICLE_RETENTION_DAYS` (30), except ones a user pinned or saved.

`npm run seed` only adds what is missing, so it is safe to run again. It also moves sites whose feed address changed (people following them keep following) and removes the ones listed in `data/retired-sites.json`.

To add or edit sites and categories, create an account, then make it an admin:

```bash
npm run make-admin -- you@example.com
```

## Scripts

- `npm run dev`: start, restarting on file changes
- `npm start`: start
- `npm test`: API and feed tests (needs MongoDB; uses a throwaway database and a local test feed server)
- `npm run seed`: add starter categories and sites
- `npm run fetch`: read every feed once and show the results; `npm run fetch -- Wired` reads only matching sites
- `npm run messages`: show the latest contact form messages (they are stored, not emailed)
- `npm run make-admin -- <email>`: give an account admin rights

## API

Send JSON. Endpoints marked 🔒 need `Authorization: Bearer <token>`; 🛡️ also need an admin account.

| Method | Path | Does |
|---|---|---|
| POST | `/api/auth/signup` | Create an account: `firstName`, `lastName`, `email`, `password` (8+ characters). Returns `{ token, user }` |
| POST | `/api/auth/login` | `email`, `password`. Returns `{ token, user }` |
| GET | `/api/auth/me` 🔒 | The logged-in user |
| PATCH | `/api/auth/me` 🔒 | Change `firstName`, `lastName` or `email`. A new email also needs `currentPassword` |
| POST | `/api/auth/password` 🔒 | `currentPassword`, `newPassword`. Ends every other login and returns a new `{ token, user }` |
| GET | `/api/categories` | All categories |
| POST | `/api/categories` 🛡️ | Add a category: `key`, `name`, `imageUrl` |
| GET | `/api/sites` | Sites. Optional `category=<key>` and `search=<text>` (title or description) |
| POST | `/api/sites` 🛡️ | Add a site: `category` (ID), `title`, `description`, `siteUrl`, `iconUrl`, `feedUrl` |
| PATCH | `/api/sites/:id` 🛡️ | Change any of those fields |
| DELETE | `/api/sites/:id` 🛡️ | Remove a site, its articles and every follow of it |
| GET | `/api/sites/status` 🛡️ | Feed health: last read, last error, failures, article count, and `stale` when nothing was published for 30 days |
| POST | `/api/sites/:id/fetch` 🛡️ | Read one site's feed now |
| GET | `/api/folders` 🔒 | Your folders, each with the sites followed in it |
| POST | `/api/folders` 🔒 | Create a folder: `name` |
| PATCH | `/api/folders/:id` 🔒 | Rename: `name` |
| DELETE | `/api/folders/:id` 🔒 | Delete a folder and unfollow its sites |
| POST | `/api/folders/:id/sites` 🔒 | Follow a site in this folder: `siteId` |
| DELETE | `/api/folders/:id/sites/:siteId` 🔒 | Unfollow |
| GET | `/api/articles` | Newest articles first, 20 per page. Add one of `site=<id>`, `folder=<id>` 🔒 or `following=true` 🔒. Optional `search=<text>` (every word must be in the title or description), `hours` (only the last n hours), `limit` (up to 50) and `cursor`. With a login, each article has `pinned` and `readLater`. Returns `{ articles, nextCursor }`; pass `nextCursor` back as `cursor` for the next page, until it is `null` |
| GET | `/api/saved/pins` 🔒 | Your pinned articles, last added first. Paged like `/api/articles` |
| GET | `/api/saved/readlater` 🔒 | Your Read Later list, same format |
| PUT | `/api/saved/:articleId` 🔒 | Put an article on your lists or take it off: `pinned`, `readLater` (true or false) |
| POST | `/api/contact` | Contact form: `firstName`, `lastName`, `email`, `message`. 5 per hour from one address |
| GET | `/api/contact` 🛡️ | The latest 100 contact messages |

Errors always have this shape, with `details` listing field problems when there are any:

```json
{ "error": { "code": "validation_failed", "message": "…", "details": [{ "field": "email", "message": "…" }] } }
```

Login, signup and profile changes together allow 20 attempts per 15 minutes from one address.
