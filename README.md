# stocktalk-api

Backend API for a Reddit-style app for stocks/sectors, built with **NestJS + PostgreSQL + TypeORM**.

This README documents **every tool and command** used to set the project up from scratch on macOS, so you (or a teammate) can reproduce it on a clean machine.

---

## Tech stack

| Layer       | Choice                | Why                                                        |
| ----------- | --------------------- | ---------------------------------------------------------- |
| Framework   | NestJS (Node + TS)    | Structured, modular, great for a growing REST API          |
| Database    | PostgreSQL 16         | Relational data (users, posts, comments, votes, follows)   |
| ORM         | TypeORM               | First-class NestJS integration, entity-based schema        |
| Validation  | class-validator / DTO | Automatic request validation                               |
| Passwords   | bcryptjs              | Pure-JS hashing, no native build step                      |

---

## 0. Prerequisites — install the toolchain (macOS)

The project requires **Node.js**, **npm**, the **NestJS CLI**, and **PostgreSQL**.
On a fresh Mac none of these were installed (only [Homebrew](https://brew.sh) was present).

### Check what you already have

```bash
node --version      # JavaScript runtime
npm --version       # Node package manager (ships with Node)
nest --version      # NestJS CLI
psql --version      # PostgreSQL client
brew --version      # Homebrew (package manager for macOS)
```

If any command prints "command not found", install it below.

### Install Homebrew (if missing)

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

### Install Node.js (includes npm) and PostgreSQL

```bash
brew install node postgresql@16
```

### Put PostgreSQL 16 on your PATH

`postgresql@16` is "keg-only", so add it to your shell PATH. Add this line to
`~/.zshrc` (then restart the terminal or run `source ~/.zshrc`):

```bash
export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"
```

### Start the PostgreSQL service

```bash
brew services start postgresql@16     # starts now + on login
# check it is running:
brew services list
```

### Install the NestJS CLI globally

```bash
npm install -g @nestjs/cli
```

Verified versions used for this project:

- Node `v26.3.0`
- npm `11.16.0`
- NestJS CLI `11.0.23`
- PostgreSQL `16.14`

---

## 1. Create the project

```bash
cd ~/Documents
nest new stocktalk-api --package-manager npm
cd stocktalk-api
```

## 2. Install project dependencies

```bash
# Database + ORM + config + validation
npm install @nestjs/typeorm typeorm pg @nestjs/config class-validator class-transformer

# Password hashing (pure JS — no native compiler needed)
npm install bcryptjs
```

## 3. Create the database

```bash
createdb stocktalk
# confirm it exists:
psql -l | grep stocktalk
```

> On a Homebrew Postgres install, your macOS username (e.g. `mac`) is a
> superuser with no password by default, which is why `DB_PASSWORD` is empty
> below. For production, create a dedicated user with a password.

## 4. Configure environment variables

Copy `.env.example` to `.env` and adjust if needed:

```bash
cp .env.example .env
```

`.env`:

```env
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=mac
DB_PASSWORD=
DB_NAME=stocktalk

# Auto-create tables from entities. DEV ONLY — use migrations in production.
DB_SYNCHRONIZE=true

POSTS_MAX_LIMIT=200
POST_EDIT_WINDOW_MINUTES=30
NOTIFICATIONS_MAX_LIMIT=50
NOTIFICATIONS_MAX_AGE_DAYS=5
```

---

## 5. Run the app

```bash
# development (auto-reload on changes)
npm run start:dev

# production-style (compiled)
npm run build
npm run start:prod
```

When it boots you should see:

```
stocktalk-api running on http://localhost:3000
```

---

## API

### Endpoint overview

| Method & path                                  | Purpose                                  |
| ---------------------------------------------- | ---------------------------------------- |
| `GET    /health`                               | Public health check                      |
| `GET    /api/health`                           | Public health check                      |
| `GET    /auth/me`                              | Current Firebase user                    |
| `POST   /storage/signed-url`                   | GCS write signed URL (Firebase token)    |
| `GET    /users/check-username?username=`       | Check if a username is available         |
| `GET    /users/search?q=`                      | Search users by username or name (prefix, min 3 chars) |
| `GET    /users/:id`                            | Get a user's details (includes `followerCount`; `email` only for yourself) |
| `GET    /users/:id/posts`                      | Paginated posts by that user (empty if blocked) |
| `GET    /users/:id/followers`                  | Users who follow this profile (empty if blocked) |
| `GET    /users/:id/following`                  | Users this profile follows (empty if blocked) |
| `PATCH  /users/me`                             | Edit the logged-in user's profile        |
| `PATCH  /users/me/username`                    | Change the logged-in user's username     |
| `POST   /users/me/deletion`                    | Start the 30-day account deletion grace period |
| `GET    /stocks?page=&limit=&sectorId=&sector=` | Paginated stocks (optional sector filter) |
| `GET    /stocks/:id`                           | Single stock (includes sector)           |
| `GET    /stocks/favourites?page=&limit=`       | Paginated favourite stocks               |
| `GET    /stocks/sectors`                       | List all sectors (legacy; use `/sectors`) |
| `GET    /stocks/search?q=`                     | Search stocks (prefix, min 3 chars)      |
| `PATCH  /stocks/:id/favourite`                 | Mark/unmark a stock as favourite         |
| `GET    /sectors?page=&limit=`                 | Paginated sectors                        |
| `GET    /sectors/:idOrSlug`                    | Single sector by UUID or slug             |
| `GET    /sectors/:idOrSlug/stocks?page=&limit=` | Paginated stocks in a sector            |
| `GET    /follows`                              | List stocks, sectors, and users you follow (each user has `notificationLevel`) |
| `POST   /follows/stocks/:stockId`              | Follow a stock                           |
| `DELETE /follows/stocks/:stockId`              | Unfollow a stock                         |
| `POST   /follows/sectors/:sectorId`            | Follow a sector                          |
| `DELETE /follows/sectors/:sectorId`            | Unfollow a sector                        |
| `POST   /follows/users/:targetUserId`          | Follow another user                      |
| `DELETE /follows/users/:targetUserId`          | Unfollow another user                    |
| `PATCH  /follows/users/:targetUserId/notifications` | Turn alerts for their new posts on or off: `{ "level": "all" \| "none" }`. `404` if you don't follow them |
| `POST   /posts`                                | Create a post                            |
| `GET    /posts?feed=&sectorIds=&stockIds=&order=&cursor=&limit=` | Paginated feed. At most `POSTS_MAX_LIMIT` posts across all pages (default 200) |
| `GET    /posts/:id`                            | Get a single post (includes `viewCount`) |
| `POST   /posts/:id/views`                      | Increment that post's view count         |
| `PATCH  /posts/:id`                            | Edit a post (author only, for `POST_EDIT_WINDOW_MINUTES` after posting) |
| `POST   /posts/:id/poll/vote`                  | Vote in a post's poll: `{ "optionId" }`. One final vote each |
| `POST   /posts/:postId/like`                   | Like a post                              |
| `POST   /posts/:postId/dislike`                | Dislike a post                           |
| `DELETE /posts/:postId/like`                   | Unlike / remove your reaction            |
| `DELETE /posts/:postId/reaction`               | Remove your like/dislike (alias)         |
| `POST   /posts/:postId/comments`               | Comment, or reply (one level deep)       |
| `GET    /posts/:postId/comments?page=&limit=`  | List comments with their replies         |
| `POST   /posts/:postId/reports`                | Report a post (reason + message)         |
| `GET    /admin/post-reports?status=&page=&limit=` | Admin: list post reports              |
| `PATCH  /admin/post-reports/:id`               | Admin: set report status                 |
| `GET    /notifications?limit=&cursor=`         | Alerts: last `NOTIFICATIONS_MAX_AGE_DAYS` days, at most `NOTIFICATIONS_MAX_LIMIT` total |
| `GET    /blocks`                               | Users you blocked                        |
| `POST   /blocks/users/:targetUserId`           | Block a user (hides content both ways)   |
| `DELETE /blocks/users/:targetUserId`           | Unblock a user                           |
| `POST   /ads/install`                          | Public. Report a new install to X ads: `{ "advertisingId", "installedAt" }`. `502` if X didn't take it |
| `POST   /ads/sign-up`                          | Same for a sign-up: `{ "advertisingId" }`. Ignored unless the account is under a day old |

### Users

#### Create a user — `POST /users`

```json
{
  "username": "value_investor",
  "email": "vi@example.com",
  "password": "secret123",
  "fullName": "Vivian Investor",
  "investingStyle": "value",
  "bio": "Long-term value investing.",
  "youtubeLink": "https://youtube.com/@vi",
  "instagramLink": "https://instagram.com/vi",
  "websiteLink": "https://vi.example.com",
  "twitterLink": "https://twitter.com/vi",
  "profilePhotoUrl": "https://cdn.example.com/vi.png"
}
```

Validation rules:

- `username`: 3–20 chars, letters/numbers/underscore only, unique among accounts that are not `DELETED` (required)
- `email`: valid email, unique among accounts that are not `DELETED` (required)
- `password`: 8–64 chars, stored hashed, never returned (required)
- `fullName`: up to 100 chars (optional)
- `investingStyle`: one of `value`, `growth`, `dividend`, `day_trading`, `swing_trading`, `long_term`, `index`, `options`, `crypto` (optional)
- `bio`: up to 500 chars (optional)
- `youtubeLink` / `instagramLink` / `websiteLink` / `twitterLink` / `profilePhotoUrl`: valid URLs (optional)

Returns `201 Created` with the user (no password). Errors: `409` (duplicate), `400` (validation).

#### Check username availability — `GET /users/check-username?username=`

```bash
curl "http://localhost:3000/users/check-username?username=trader_joe"
# -> {"username":"trader_joe","available":false}
```

`username` follows the same rules as signup (3–20 chars, letters/numbers/underscore);
otherwise returns `400`.

#### Search users — `GET /users/search?q=`

Find public user profiles whose **username** or **full name** starts with `q`
(case-insensitive). Requires at least **3** characters; returns up to **20**
matches, as public profiles (see `GET /users/:id`).

```bash
curl "http://localhost:3000/users/search?q=tra"
# -> [ { "id": "...", "username": "trader_joe", "fullName": "...", ... }, ... ]
```

Returns `400` if `q` is shorter than 3 characters. Each result includes `blocked`. A blocked user is a **preview** only (`id`, `username`, `fullName`, `profilePhotoUrl`, `blocked: true`) — no email, bio, or posts.

#### Get user details — `GET /users/:id`

Returns `200` with the user, or `404` if not found. `followerCount` is how many users follow this user. It is updated when someone follows or unfollows them.

For **another user** you get their public profile:

```json
{
  "id": "firebase-uid",
  "username": "trader_joe",
  "fullName": "Joe",
  "followerCount": 12,
  "bio": null,
  "investingStyle": null,
  "youtubeLink": null,
  "instagramLink": null,
  "websiteLink": null,
  "twitterLink": null,
  "profilePhotoUrl": null,
  "createdAt": "2026-12-01T00:00:00.000Z",
  "updatedAt": "2026-12-01T00:00:00.000Z",
  "blocked": false
}
```

For **your own id** the response also has `email`, `deletionStatus`, `deletionRequestedAt`, and `scheduledDeletionDate`. `GET /auth/me`, `PATCH /users/me`, and `POST /users/me/deletion` return those too.

No endpoint returns them for anyone else. Users in search, followers / following, `GET /follows`, post and comment authors, and post reports (admin endpoints included) are always public profiles without these four fields, even when that user is you.

#### User posts — `GET /users/:id/posts`

Same cursor pagination as the feed (`order`, `limit`, `cursor`). Across all pages you can load at most **`POSTS_MAX_LIMIT`** posts (default **200**). After that `nextCursor` is `null`.

If you have a **block relationship** with that user (either direction), the response is an empty page (`items: []`) — not a 404. Unknown or deleted user is `404`.

```bash
curl "http://localhost:3000/users/<firebase-uid>/posts?order=desc&limit=20" \
  -H "Authorization: Bearer <firebase-id-token>"
```

#### Followers & following — `GET /users/:id/followers` · `GET /users/:id/following`

Anyone signed in can list another user's **followers** (people who follow them) or **following** (people they follow). These lists are normal cursor pages (`limit` default 10, max 50 per request) with **no** 200-item lifetime cap — keep passing `nextCursor` until it is `null`. Users you have a block relationship with are omitted from the lists. If you are blocked with the profile owner, both endpoints return an empty page.

```bash
curl "http://localhost:3000/users/<firebase-uid>/followers?limit=20" \
  -H "Authorization: Bearer <firebase-id-token>"
curl "http://localhost:3000/users/<firebase-uid>/following?limit=20" \
  -H "Authorization: Bearer <firebase-id-token>"
```

If you have a **block relationship** with that user (either direction), `GET /users/:id` does **not** return email, bio, links, or posts. You get a preview:

```json
{
  "id": "firebase-uid",
  "username": "trader_joe",
  "fullName": "Joe",
  "profilePhotoUrl": null,
  "blocked": true
}
```

#### Edit user — `PATCH /users/me`

Updates the user in the Firebase token. Send only the fields you want to change. Username, email, and password are not editable here (for the username, see below).

```bash
curl -X PATCH http://localhost:3000/users/me \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"bio":"value + dividends","investingStyle":"dividend"}'
```

Returns `200` with the updated user.

#### Change username — `PATCH /users/me/username`

Accounts get a username made from the email on their first request. This replaces it.

```bash
curl -X PATCH http://localhost:3000/users/me/username \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"username":"trader_joe"}'
```

Returns `200` with the updated user. Same rules as signup: `400` if the format is wrong, `409` if another account has it. Sending the current username is allowed.

#### Request account deletion — `POST /users/me/deletion`

Starts a **30-day** grace period for the Firebase user. No request body.

```bash
curl -X POST http://localhost:3000/users/me/deletion \
  -H "Authorization: Bearer <firebase-id-token>"
```

Returns `200` with the user. New fields:

| Field | Values |
| ----- | ------ |
| `deletionStatus` | `ACTIVE` (default), `PENDING_DELETION`, or `DELETED` |
| `deletionRequestedAt` | When deletion was requested, or `null` |
| `scheduledDeletionDate` | 30 days after the request, or `null` |

The first call sets `deletionStatus` to `PENDING_DELETION`. Calling it again while the account is already pending returns the same schedule and does not move the date. Posts, comments, and follows stay in place during the grace period. The user row is not removed.

Signing in again cancels it. Firebase `auth_time` changes on a new sign-in and stays the same when the ID token is only refreshed, so the session that requested deletion stays pending. The next sign-in sets `deletionStatus` back to `ACTIVE` and clears both timestamps. `GET /auth/me` then returns the restored user. An account already marked `DELETED` cannot sign in.

`GET /users/:id` and `GET /users/search` omit `DELETED` accounts (`404` / no match). A `DELETED` username or email can be used again.

### Stocks & sectors (predefined, seeded on startup)

A stock can belong to **many sectors**, and a sector can contain **many stocks**.
That membership is stored in `stock_sectors` (composite primary key, indexed by sector).
`sectorId` / `sector` on a stock is still the **primary** sector, so older clients keep working.
`sectors` is the full list. `followerCount` on a stock or sector is how many users follow it.

List endpoints return **paginated** JSON (`page` default `1`, `limit` default `10`, max `50`).
`GET /stocks?sector=` and `GET /sectors/:slug/stocks` include every stock linked to that sector, not only the primary one.

**Sector response**

```json
{
  "id": "sector-uuid",
  "name": "Technology",
  "slug": "technology",
  "followerCount": 4
}
```

**Stock response**

```json
{
  "id": "stock-uuid",
  "symbol": "AMZN",
  "name": "Amazon.com Inc.",
  "exchange": "NASDAQ",
  "isFavourite": false,
  "about": "Operates e-commerce, AWS cloud, advertising, and subscription services.",
  "marketCap": "1900000000000",
  "followerCount": 8,
  "sectorId": "consumer-uuid",
  "sector": { "id": "consumer-uuid", "name": "Consumer Discretionary", "slug": "consumer-discretionary", "followerCount": 2 },
  "sectors": [
    { "id": "consumer-uuid", "slug": "consumer-discretionary" },
    { "id": "tech-uuid", "slug": "technology" }
  ]
}
```

`marketCap` is USD as a string (PostgreSQL `bigint`). `about` may be `null`.

```bash
# Paginated stocks (optional filter by sector UUID or slug)
curl "http://localhost:3000/stocks?page=1&limit=10"
curl "http://localhost:3000/stocks?sector=technology"
curl "http://localhost:3000/stocks?sectorId=<sectorUuid>"

# Single stock
curl http://localhost:3000/stocks/<stockId>

# Paginated sectors
curl "http://localhost:3000/sectors?page=1&limit=10"

# Single sector by UUID or slug
curl http://localhost:3000/sectors/technology

# Stocks in a sector (paginated)
curl "http://localhost:3000/sectors/technology/stocks?page=1&limit=10"

# Legacy: all sectors (non-paginated array)
curl http://localhost:3000/stocks/sectors

# Search by symbol or name — requires at least 3 characters (max 20 hits)
curl "http://localhost:3000/stocks/search?q=app"   # -> AAPL

# Favourite stocks (paginated)
curl "http://localhost:3000/stocks/favourites?page=1&limit=10"

# Mark / unmark a stock as favourite
curl -X PATCH http://localhost:3000/stocks/<stockId>/favourite \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"isFavourite":true}'
```

`GET /stocks/search?q=` returns `400` if `q` is shorter than 3 characters.
Passing both `sectorId` and `sector` on `GET /stocks` returns `400`.
Each stock has an `isFavourite` boolean (default `false`).

### Follows

The signed-in user comes from the Bearer token. Do not put a user id in the path.

```bash
# Follow a stock / sector / user  (201)
curl -X POST http://localhost:3000/follows/stocks/<stockId> \
  -H "Authorization: Bearer <firebase-id-token>"
curl -X POST http://localhost:3000/follows/sectors/<sectorId> \
  -H "Authorization: Bearer <firebase-id-token>"
curl -X POST http://localhost:3000/follows/users/<targetFirebaseUid> \
  -H "Authorization: Bearer <firebase-id-token>"

# List your follows -> { "stocks": [...], "sectors": [...], "users": [...] }
curl http://localhost:3000/follows \
  -H "Authorization: Bearer <firebase-id-token>"

# Unfollow  (204 No Content)
curl -X DELETE http://localhost:3000/follows/stocks/<stockId> \
  -H "Authorization: Bearer <firebase-id-token>"
```

Following the same target twice is idempotent (returns the existing follow and does not change the count).
Unfollow returns `204` and decreases `followerCount` (it never goes below 0).
Unknown user/stock/sector returns `404`; following yourself returns `400`.

```json
{
  "stocks": [{ "id": "...", "symbol": "AAPL", "about": "...", "marketCap": "3400000000000", "followerCount": 3, "sectors": [] }],
  "sectors": [{ "id": "...", "slug": "technology", "followerCount": 5 }],
  "users": [{ "id": "firebase-uid", "username": "trader_joe", "followerCount": 1 }]
}
```

### Posts

Posts carry denormalized `likeCount`, `dislikeCount`, `commentCount`, and `viewCount` so
feeds and "how many likes" reads never need aggregate queries.

Call `POST /posts/:id/views` when a client opens a post. Blocked viewers get `404` (same as `GET /posts/:id`). Returns `{ "id", "viewCount" }`.

```bash
# Create a post (author is the Firebase user).
# Optional tags: sectorId, stockId — either, both, or neither.
# Optional mentions: mentionedUserIds (Firebase user ids, max 3 unique, cannot include yourself).
curl -X POST http://localhost:3000/posts \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"title":"NVDA earnings","body":"Strong quarter @trader_joe",
       "imageUrl":"https://img.example.com/n.png",
       "links":["https://example.com/a"],
       "sectorId":"<sectorId>","stockId":"<stockId>",
       "mentionedUserIds":["<firebase-uid>"]}'

# Get one post
curl http://localhost:3000/posts/<postId>

# Edit a post — only the author may edit (others get 403).
# Send only what changes: body, imageUrl, links, sectorId, stockId, mentionedUserIds.
# null removes the image or a tag; "" and [] clear the body and the links.
curl -X PATCH http://localhost:3000/posts/<postId> \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"body":"Strong quarter, guidance raised","stockId":null}'
```

**Editing** works for **`POST_EDIT_WINDOW_MINUTES`** (default **30**) after posting, then `PATCH` returns `403`. The title can't be edited (`400`). To change the limit, set that variable on the Cloud Run service: no new build, no app update, and posts already up follow the new limit too. It isn't in `cloudbuild*.yaml`, so a deploy keeps the value you set.

While a post can be edited, its author (nobody else) also gets `editableUntil`. Everyone gets `editedAt`: when it was last edited, or `null`. Edits don't send notifications.

#### Polls

Add `poll` to `POST /posts` to make the post a poll. The title is the question.

```bash
curl -X POST http://localhost:3000/posts \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Which bank stock are you tracking?","poll":{"options":["HDFC Bank","SBI"],"durationDays":1,"durationHours":6}}'

curl -X POST http://localhost:3000/posts/<postId>/poll/vote \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"optionId":"<optionId>"}'
# returns the poll, now with results
```

2 to 4 different options of up to 40 characters, open for `durationDays` (0 to 7) plus `durationHours` (0 to 23, optional): at least 1 hour and at most 7 days in all. The question, options and end time can't be edited.

Every post includes `poll`, or `null` if it has none:

```json
{ "endsAt": "...", "ended": false, "totalVotes": 12, "myOptionId": null,
  "options": [ { "id": "...", "text": "HDFC Bank", "voteCount": null } ] }
```

`voteCount` is `null` until the viewer votes or the poll ends. The author always sees it, and can vote too. Nobody can see who voted for what. A different second vote, or voting after the end, returns `409`; repeating the same vote returns the results.

#### Feed (paginated)

`GET /posts?feed=<mode>&sectorIds=<id>,<id>&stockIds=<id>&order=desc&limit=10&cursor=<opaque>`

`limit` defaults to 10 (how many posts **this request** returns). **`POSTS_MAX_LIMIT`** (default **200**) is a **lifetime cap for that paging session**: all pages combined never return more than 200 posts. Example: 250 posts in the DB, `limit=10` → 20 pages (200 posts), then `nextCursor` is `null` even though 50 remain. The same cap applies to `GET /users/:id/posts`. You must pass `nextCursor` as `cursor`; a request with no cursor starts a new session from the newest posts.

Every feed call needs `Authorization: Bearer <firebase-id-token>`. Following modes use that token's user. There is no `userId` query parameter. The feed uses **cursor pagination** (keyset on `createdAt` + `id`), not page offsets. Pass `nextCursor` from the previous response as `cursor`. Omit `cursor` for the first page.

| `feed` mode          | Returns                                            |
| -------------------- | -------------------------------------------------- |
| `all` (default)      | All posts, newest first                            |
| `following_users`    | Posts by users the token user follows (empty if none) |
| `following_sectors`  | Posts in sectors the token user follows (empty if none) |
| `following`          | Posts by followed users, in followed sectors, or about followed stocks. If that set is empty, the latest posts overall (`fallback: true`) |

`sectorIds` and `stockIds` are optional comma-separated UUID lists (max 20 each). On `feed=all` a post matches if its sector **or** its stock is in those lists. Example: posts about Technology or AAPL.

`order` is `desc` (default, newest first) or `asc`.

Response when the followed feed has matches:

```json
{
  "items": [ { "id": "...", "title": "...", "sectorId": "...", "stockId": "...", "likeCount": 0, "dislikeCount": 0, "commentCount": 0, "viewCount": 0, "createdAt": "..." } ],
  "limit": 10,
  "nextCursor": "opaque-or-null"
}
```

`nextCursor` is `null` on the last page. Author objects are public profiles (see `GET /users/:id`): no `email`, deletion fields, or `password`. Each post includes `mentions`: `{ id, username, fullName, profilePhotoUrl }[]` (empty if nobody was tagged).

Resolve mention targets with `GET /users/search?q=` (min 3 characters), then send their `id` values as `mentionedUserIds`. Duplicate ids are ignored. More than **3 unique** ids returns `400`. Tagging yourself returns `400`. An unknown id returns `404`. Omit `mentionedUserIds` on `PATCH` to leave mentions unchanged; send `[]` to clear them.

Response when `feed=following` has nothing to show (no follows, or no posts for those follows):

```json
{ "items": [], "limit": 10, "nextCursor": null, "fallback": true }
```

When `fallback` is true, `items` are the latest posts overall.

```bash
curl "http://localhost:3000/posts?sectorIds=<sectorId>&stockIds=<stockId>&order=desc&limit=10" \
  -H "Authorization: Bearer <firebase-id-token>"

curl "http://localhost:3000/posts?feed=following&limit=10" \
  -H "Authorization: Bearer <firebase-id-token>"

curl "http://localhost:3000/posts?feed=following&limit=10&cursor=<nextCursor>" \
  -H "Authorization: Bearer <firebase-id-token>"
```

### Likes / Dislikes

One reaction per user per post; liking then disliking switches it.

```bash
curl -X POST   http://localhost:3000/posts/<postId>/like     -H "Authorization: Bearer <firebase-id-token>"
curl -X POST   http://localhost:3000/posts/<postId>/dislike  -H "Authorization: Bearer <firebase-id-token>"
curl -X DELETE http://localhost:3000/posts/<postId>/like     -H "Authorization: Bearer <firebase-id-token>"
curl -X DELETE http://localhost:3000/posts/<postId>/reaction -H "Authorization: Bearer <firebase-id-token>"
# each returns: { postId, userId, reaction, likeCount, dislikeCount }
# Posts also expose likeCount, dislikeCount, commentCount, viewCount on GET /posts and GET /posts/:id
curl -X POST http://localhost:3000/posts/<postId>/views -H "Authorization: Bearer <firebase-id-token>"
# -> { "id": "<postId>", "viewCount": 12 }
```

### Comments & replies (one level deep)

```bash
# Top-level comment
curl -X POST http://localhost:3000/posts/<postId>/comments \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"body":"Great call!","mentionedUserIds":["<firebase-uid>"]}'

# Reply to a top-level comment (pass parentCommentId)
curl -X POST http://localhost:3000/posts/<postId>/comments \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"body":"Thanks!","parentCommentId":"<commentId>"}'
# Replying to a reply returns 400 (max depth = 1).

# List top-level comments (paginated), each with its replies
curl "http://localhost:3000/posts/<postId>/comments?page=1&limit=10"
```

Each comment and reply includes `mentions` (same shape as on posts). Use `GET /users/search?q=` for the @ picker, then pass `mentionedUserIds`. Same rules as posts: max 3 unique users, no self-mention, unknown ids are `404`. You cannot mention a user you have a block relationship with (`400`).

### Notifications — `GET /notifications`

Returns the signed-in user's alerts, newest first. Only rows from the last **`NOTIFICATIONS_MAX_AGE_DAYS`** days (default **5**) are included, **and** you can load at most **`NOTIFICATIONS_MAX_LIMIT`** (default **50**) alerts across all pages of that session. Whichever bound is hit first wins: 20 alerts in 5 days → 20; 80 in 5 days → 50 then `nextCursor` is `null`. Older than 5 days are never returned.

```bash
curl "http://localhost:3000/notifications?limit=50" \
  -H "Authorization: Bearer <firebase-id-token>"
```

### Block a user

Blocking is **mutual for content**: neither person sees the other's posts or comments. One row (`POST /blocks/users/:id`) is enough. Unblock is only by the blocker (`DELETE`).

```bash
curl -X POST http://localhost:3000/blocks/users/<firebase-uid> \
  -H "Authorization: Bearer <firebase-id-token>"
curl http://localhost:3000/blocks \
  -H "Authorization: Bearer <firebase-id-token>"
curl -X DELETE http://localhost:3000/blocks/users/<firebase-uid> \
  -H "Authorization: Bearer <firebase-id-token>"
```

You cannot block yourself (`400`). Missing user is `404`. Blocking is idempotent. On block the API also **unfollows both ways** and deletes **notifications** between the two users. Follow, like/dislike, and comment on that person's posts return **`404`** (no leak that the post exists) or **`403`** for follow. New notifications (comment / follow / new post) are not created.

### Report a post

Does **not** hide or delete the post. Creates a moderation row (`status` starts as `pending`).

```bash
curl -X POST http://localhost:3000/posts/<postId>/reports \
  -H "Authorization: Bearer <firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"reason":"spam","message":"Promotional links in the body"}'
```

`reason` is one of: `spam`, `harassment`, `hate`, `misinformation`, `violence`, `sexual`, `copyright`, `other`. You cannot report your own post (`400`). Reporting the same post twice is `409`.

Admins (Firebase custom claim `roles` includes `admin`, or uid in `ADMIN_USER_IDS`) can list and update status. Updating status does **not** hide the post.

```bash
curl "http://localhost:3000/admin/post-reports?status=pending&page=1&limit=10" \
  -H "Authorization: Bearer <admin-firebase-id-token>"
curl -X PATCH http://localhost:3000/admin/post-reports/<reportId> \
  -H "Authorization: Bearer <admin-firebase-id-token>" \
  -H "Content-Type: application/json" \
  -d '{"status":"reviewed"}'
```

`status` is `pending`, `reviewed`, or `dismissed`.

### Create a user (minimal) with curl

```bash
curl -X POST http://localhost:3000/users \
  -H "Content-Type: application/json" \
  -d '{"username":"trader_joe","email":"joe@example.com","password":"secret123"}'
```

---

## Project structure

```
stocktalk-api/
├── .env                       # local environment variables (not committed)
├── .env.example               # template for .env
├── src/
│   ├── app.module.ts          # root module — config + TypeORM + feature modules
│   ├── main.ts                # bootstrap + global validation pipe
│   ├── users/
│   │   ├── dto/
│   │   │   ├── create-user.dto.ts   # create payload + validation
│   │   │   └── update-user.dto.ts   # profile edit payload (partial)
│   │   ├── entities/
│   │   │   └── user.entity.ts       # "users" table, InvestingStyle, deletion status
│   │   ├── users.controller.ts      # POST / GET :id / PATCH me / POST me/deletion
│   │   ├── users.service.ts         # hashing, create, find, update, soft delete
│   │   └── users.module.ts
│   ├── stocks/
│   │   ├── entities/
│   │   │   ├── sector.entity.ts     # "sectors" table
│   │   │   └── stock.entity.ts      # "stocks" table (-> sector)
│   │   ├── dto/                     # list/filter/favourite payloads
│   │   ├── stocks.seed.ts           # predefined sectors + stocks
│   │   ├── stocks.controller.ts     # GET /stocks, search, favourites
│   │   ├── sectors.controller.ts    # GET /sectors, sector stocks
│   │   ├── stocks.service.ts        # seeding + stock queries
│   │   ├── sectors.service.ts       # sector queries
│   │   └── stocks.module.ts
│   ├── follows/
│   │   ├── entities/
│   │   │   └── follow.entity.ts     # "follows" (user -> stock|sector|user)
│   │   ├── follows.controller.ts    # follow / unfollow / list
│   │   ├── follows.service.ts
│   │   └── follows.module.ts
│   └── posts/
│       ├── entities/
│       │   ├── post.entity.ts           # "posts" (+ denormalized counters)
│       │   ├── post-reaction.entity.ts  # "post_reactions" (like|dislike)
│       │   └── comment.entity.ts        # "comments" (self-ref, depth 1)
│       ├── dto/                         # create/update/feed/reaction/comment
│       ├── posts.controller.ts          # POST / feed / GET :id / PATCH :id
│       ├── posts.service.ts             # create, edit-by-owner, feed
│       ├── reactions.controller.ts      # like / dislike / remove
│       ├── reactions.service.ts         # reaction + counter maintenance
│       ├── comments.controller.ts       # comment / reply / list
│       ├── comments.service.ts          # depth-1 replies + counters
│       └── posts.module.ts
└── README.md
```

### Data model (tables)

```
users        — accounts + profile; deletion_status, deletion_requested_at, scheduled_deletion_date
sectors      — predefined market sectors
stocks       — predefined tickers (-> sector)
user_follows   — follower_id -> followee_id (real foreign keys)
stock_follows  — user_id -> stock_id
sector_follows — user_id -> sector_id
posts        — author -> user, optional -> sector & stock, like/dislike/comment counts
stock_sectors — many-to-many stock <-> sector (stock_id, sector_id)
users/stocks/sectors.follower_count — denormalized follow counts
stocks.about, stocks.market_cap — company description and USD market cap
post_reactions — one (user, post) row, type = like | dislike
comments     — post -> comment, optional parent (one level of replies)
post_mentions / comment_mentions — who was tagged on a post or comment
user_blocks — blocker_id -> blocked_id (content hidden both ways)
post_reports — reporter, post, reason, message, status (moderation; does not hide)
```

---

## Authentication (Firebase ID token)

Android signs in with **Firebase Google Sign-In** and sends the **Firebase ID token** on every protected request. The backend verifies it with the Firebase Admin SDK. There is **no custom backend JWT**.

```
[ Android App ] --(Google Sign-In)--> [ Firebase Auth ]
       |
       |  Authorization: Bearer <Firebase ID token>
       v
[ NestJS API ] -- verifyIdToken --> [ users.id = Firebase uid ]
```

`users.id` in PostgreSQL is the Firebase Auth UID.

### Environment

Firebase Admin uses **Application Default Credentials** (no JSON path in code).

```env
FIREBASE_PROJECT_ID=your-firebase-project-id
```

Local:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=./secrets/firebase-service-account.json
```

Cloud Run uses the runtime service account automatically. Grant it **Firebase Admin** (or a custom role that can verify ID tokens).

### Android flow

1. Google Sign-In via Firebase Auth
2. `FirebaseAuth.getInstance().currentUser.getIdToken(true)`
3. Call the API with:

```http
Authorization: Bearer <firebase-id-token>
```

On the first authenticated request, the API creates a `users` row with `id = uid` if it does not exist.

If that row is `PENDING_DELETION` and this token is a new sign-in (`auth_time` later than `deletionRequestedAt`), the API sets the account back to `ACTIVE` and clears the deletion timestamps. Refreshing the same session does not cancel a deletion request. A `DELETED` account is rejected.

### `GET /auth/me` (protected)

Returns `{ uid, email, roles, user }` for the current Firebase user.

### Public vs protected

Every route that reads or writes the database requires a Firebase ID token. Only the health checks are public:

| Route | Purpose |
| ----- | ------- |
| `GET /` | Hello |
| `GET /health`, `GET /api/health` | Health checks |

The signed-in user is `auth.uid` from the token. Feeds, follows, profile edits, posts, comments, reactions, and signed URLs use that id. Do not send your own user id in the query or path. `GET /users/:id` still takes an id when you want **another** user's profile.

Error shape:

```json
{ "error": { "code": "UNAUTHORIZED", "message": "Invalid or expired Firebase token" } }
```

---

## Image uploads (GCS signed URLs)

Authenticated clients request a **write-only V4 signed URL**, then upload directly to Google Cloud Storage with `PUT` (no file bytes through the API).

### Environment variables

```env
GCS_BUCKET_NAME=stocktalk-uploads
```

GCS also uses ADC. The Cloud Run service account needs **Storage Object Admin** (or object create) plus **Service Account Token Creator** so it can mint V4 signed URLs.

### `POST /storage/signed-url` (protected)

**Request**

```http
Authorization: Bearer <firebase-id-token>
Content-Type: application/json

{
  "fileName": "photo.jpg",
  "contentType": "image/jpeg",
  "type": "post_image"
}
```

`type` picks the folder:

| `type` | Saved as |
|---|---|
| `profile` | `profile/<userId>/<uuid>.jpg` |
| `post_image` | `posts/images/<userId>/<uuid>.jpg` |
| not sent (older app versions) | `uploads/<userId>/<uuid>.jpg` |

Reserved for later: `posts/videos/<userId>/<videoId>/original.mp4` and `thumbnail.jpg`.

Allowed `contentType` values: `image/jpeg`, `image/png`, `image/webp`, `image/gif`.

**Response**

```json
{
  "uploadUrl": "https://storage.googleapis.com/...",
  "objectName": "posts/images/<userId>/<uuid>.jpg",
  "publicUrl": "https://storage.googleapis.com/<bucket>/posts/images/<userId>/<uuid>.jpg",
  "contentType": "image/jpeg",
  "headers": {
    "content-type": "image/jpeg",
    "x-goog-content-length-range": "0,10485760",
    "cache-control": "public, max-age=31536000, immutable"
  },
  "expiresInSeconds": 900
}
```

**App upload** (send every header from `headers`, and no `Authorization` header)

```http
PUT <uploadUrl>
Content-Type: image/jpeg
x-goog-content-length-range: 0,10485760
Cache-Control: public, max-age=31536000, immutable

<binary image data>
```

Then save `publicUrl` in your post/profile record via the normal API.

### Public read access (required for images to load)

The app shows images straight from `publicUrl`, so anyone must be able to read a file.
`legacyObjectReader` allows that without letting anyone list the bucket:

```bash
gcloud storage buckets add-iam-policy-binding gs://YOUR_BUCKET_NAME \
  --member=allUsers \
  --role=roles/storage.legacyObjectReader \
  --project=YOUR_PROJECT
```

### GCS bucket CORS (required for Android direct PUT)

Apply the CORS config in `config/gcs-cors.json`:

```json
[
  {
    "origin": ["*"],
    "method": ["PUT", "OPTIONS"],
    "responseHeader": ["Content-Type", "x-goog-resumable"],
    "maxAgeSeconds": 3600
  }
]
```

For production, replace `"origin": ["*"]` with your app package / domain if applicable.

```bash
gcloud storage buckets update gs://YOUR_BUCKET_NAME \
  --cors-file=config/gcs-cors.json \
  --project=tradefeedapi
```

---

## GCP environments (dev + prod)

Two isolated setups:

- **Dev:** GCP project `tradefeedapi` (Cloud Run `stocktalk-api`, SQL `stocktalk-db`, bucket `stocktalk-uploads`)
- **Prod:** GCP project `nabzprodapi` (Cloud Run `nabz-api`, SQL `nabz-db`, bucket `nabz-uploads`)

Short reference: [`docs/environments.md`](docs/environments.md). Full prod bootstrap (every command): [`docs/setup.md`](docs/setup.md).

```bash
# Dev deploy
gcloud builds submit --config cloudbuild.yaml --project=tradefeedapi

# Prod deploy
gcloud builds submit --config cloudbuild.prod.yaml --project=nabzprodapi
```

## GCP setup (Cloud Run)

### 1. Create a GCS bucket

```bash
gcloud storage buckets create gs://stocktalk-uploads \
  --location=asia-south1 \
  --uniform-bucket-level-access \
  --project=tradefeedapi
```

### 2. Apply CORS

```bash
gcloud storage buckets update gs://stocktalk-uploads \
  --cors-file=config/gcs-cors.json \
  --project=tradefeedapi
```

### 3. Grant the Cloud Run service account bucket + token-creator access

```bash
PROJECT_NUMBER=1081340460644
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud storage buckets add-iam-policy-binding gs://stocktalk-uploads \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectAdmin" \
  --project=tradefeedapi

gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/iam.serviceAccountTokenCreator" \
  --project=tradefeedapi
```

### 4. Update Cloud Run env (ADC, no mounted JSON keys)

```bash
gcloud run services update stocktalk-api \
  --region=asia-south1 \
  --project=tradefeedapi \
  --update-env-vars="GCS_BUCKET_NAME=stocktalk-uploads,FIREBASE_PROJECT_ID=tradefeedapi,DB_SYNCHRONIZE=false" \
  --remove-env-vars="GCS_KEYFILE_PATH,FIREBASE_CREDENTIALS_PATH,JWT_SECRET,JWT_EXPIRATION"
```

### 5. Deploy

Prefer Cloud Build (sets Cloud SQL, `INSTANCE_CONNECTION_NAME`, and env automatically). See `docs/setup.md`.

```bash
gcloud builds submit --config cloudbuild.yaml --project=tradefeedapi
```

---

## Database migrations

Pending migrations include Firebase UID user IDs, **posts → stocks**
(`posts.stock_id`), and **stock ↔ sector many-to-many** plus follower counts.

```bash
npm run migration:run
```

New migration files:

- `src/database/migrations/1756800000000-StockSectorsAndFollowerCounts.ts`
- `src/database/migrations/1756900000000-FollowTablesAndFeedIndexes.ts` — drops mock `follows` rows, creates `user_follows` / `stock_follows` / `sector_follows`, and adds feed indexes on `posts` and `comments`
- `src/database/migrations/1757000000000-MoveAboutMarketCapToStocks.ts` — moves `about` and `market_cap` from `sectors` to `stocks`
- `src/database/migrations/1757100000000-PostAndCommentMentions.ts` — `post_mentions` and `comment_mentions`
- `src/database/migrations/1757500000000-AddUserSoftDelete.ts` — `users.deletion_status`, `deletion_requested_at`, `scheduled_deletion_date`, and partial unique indexes on `email` and `username` (unique only while status is not `DELETED`)
- `src/database/migrations/1757600000000-AddBlocksAndPostReports.ts` — `user_blocks`, `post_reports`
- `src/database/migrations/1757700000000-AddPostViewCount.ts` — `posts.view_count`

- `stock_sectors` (`stock_id`, `sector_id`) and copies existing `stocks.sector_id`
- `stocks.about`, `stocks.market_cap`
- `follower_count` on `users`, `stocks`, and `sectors` (backfilled from `follows`)
- index `follows (target_type, target_id)`

Run migrations in production (`DB_SYNCHRONIZE=false`) **before** deploying this API. See `docs/production-migrations.md`.

On live Cloud SQL (via proxy):

```bash
cloud-sql-proxy tradefeedapi:asia-south1:stocktalk-db
DB_HOST=127.0.0.1 DB_USERNAME=stocktalk DB_PASSWORD='...' DB_NAME=stocktalk npm run migration:run
```

Keep a backup before running. Revert is not supported; restore from backup if needed.

If `DB_SYNCHRONIZE=true` locally, TypeORM may apply schema changes automatically. Use `false` in production.

---

## Postman (manual & automated API tests)

Import the collection and environments from the [`postman/`](postman/) folder. See **[postman/README.md](postman/README.md)** for:

- Import steps
- `baseUrl` and `firebaseIdToken` environment variables
- Running the full ordered test suite with the Collection Runner (or Newman)

---

## Useful commands

| Command                          | What it does                          |
| -------------------------------- | ------------------------------------- |
| `npm run start:dev`              | Run with hot reload                   |
| `npm run build`                  | Compile TypeScript to `dist/`         |
| `npm run start:prod`             | Run the compiled app                  |
| `npm run lint`                   | Lint the code                         |
| `brew services start postgresql@16` | Start the database                 |
| `brew services stop postgresql@16`  | Stop the database                  |
| `npm run migration:run`          | Apply pending DB migrations           |
| `npm run migration:show`         | Show migration status                 |
| `psql stocktalk`                 | Open a SQL shell on the database      |

---

## Next steps (suggested roadmap)

1. Set up **Cloud Build trigger** on push to `main` for auto-deploy
2. Restrict GCS bucket CORS origins for production
3. Add read signed URLs for private objects if needed
