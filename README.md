# 🎬 Elvi

**One place for every movie, show and anime you've ever watched.**

Elvi is a full-stack **MERN** app — **M**ongoDB, **E**xpress, **R**eact, **N**ode — that pulls live metadata
for movies, TV shows and anime from free, keyless public APIs, lets you create an account, and turns
everything you've watched into a rich, shareable profile page.

---

## Quick start (with MongoDB Atlas)

You need **Node.js 18+**. That's it — no local MongoDB install required.

### 1. Get a MongoDB Atlas connection string

1. Create a free cluster at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas/register) (M0 free tier is plenty).
2. **Database Access → Add New Database User** — give it a password, and give it *Read and write to any database*.
3. **Network Access → Add IP Address** — allow your own IP (or `0.0.0.0/0` for testing).
4. **Database → Connect → Drivers** and copy the connection string. It looks like:

   ```
   mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/elvi?retryWrites=true&w=majority
   ```

   Put **`elvi`** as the database name right before the `?` (as shown above).

### 2. Put the string in the config file

Open **`server/.env`** (the config file) and paste your string:

```env
PORT=5000
NODE_ENV=development

# ← paste your MongoDB Atlas URL here
MONGO_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/elvi?retryWrites=true&w=majority

JWT_SECRET=change_me_to_a_long_random_string
JWT_EXPIRES_IN=30d
CLIENT_URL=http://localhost:5173
```

> There is no `server/.env` in the zip (secrets are never shipped). Copy `server/.env.example` to `server/.env`
> and edit `MONGO_URI` — that one line is the only thing you have to change.

### 3. Install and run

From the project root:

```bash
npm run install:all     # installs server + client dependencies
npm run seed            # optional: creates the demo account (demo / demopass123) with 20 titles
npm run dev             # starts API (http://localhost:5000) + client (http://localhost:5173)
```

Open **http://localhost:5173**.

`npm run dev` runs both processes with `[api]` / `[web]` log prefixes. If you prefer separate terminals:

```bash
npm run server     # API on :5000
npm run client     # Vite on :5173
```

---

## Production build (single port)

```bash
npm run build      # builds the React client into server/public
npm run server     # Express serves the API *and* the built UI on http://localhost:5000
```

Set `NODE_ENV=production` and a strong `JWT_SECRET` in `server/.env` for a real deployment.

---

## Using a local MongoDB instead of Atlas

If you'd rather run MongoDB locally, install it and set:

```env
MONGO_URI=mongodb://127.0.0.1:27017/elvi
```

`db.js` detects the URI: `mongodb+srv://` (or any `mongodb.net` host) is treated as Atlas with TLS on and a
20 s server-selection timeout; anything else is treated as a local mongod.

---

## Environment variables (`server/.env`)

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `5000` | Port the Express API listens on |
| `NODE_ENV` | `development` | `production` for deployments |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/elvi` | **MongoDB Atlas URL** or local mongod URL |
| `JWT_SECRET` | dev secret | Signs login tokens — set a long random value in production |
| `JWT_EXPIRES_IN` | `30d` | How long a login lasts |
| `CLIENT_URL` | `http://localhost:5173` | The web origin allowed to call the API |
| `CORS_ORIGINS` | *(empty)* | Extra comma-separated origins if you deploy the UI elsewhere |

---

## What you can do

| | |
|---|---|
| 🔎 **Search everything at once** | One box queries movies, TV shows *and* anime across two providers (IMDb/Cinemeta + AniList) and merges them into one ranked list with live suggestions. |
| 🎞️ **Deep title pages** | Rating, cast, studio, runtime, genres, synopsis, trailer, full season-by-season episode lists, and "More like this". |
| 📌 **Add anything to your vault** | One tap to add. Set status (*Watching / Completed / Plan to watch / On hold / Dropped*), rate out of 10, track episode progress, mark favourites, keep private notes. |
| 📊 **A profile that means something** | Totals, average rating, episodes watched, favourites, taste breakdown by medium, 6-month activity timeline, top genres, a hall of fame and recent activity. |
| 🎨 **23 default profile pictures** | Illustrated avatars shipped in `client/public/avatars/` — pick one when you edit your profile (or register and get one assigned). |
| 💡 **Recommendations** | "Because you watched …" picks generated from your vault's genres and ratings, on both the home page and your profile. |
| 🌤️ **One visual language** | A sky hero with floating posters and drifting clouds on the home page, and the same sky header + glass pill navbar on every inner page. |
| 🌗 **Light, fast, responsive** | Built with Framer Motion, a local icon subset, and no external image/CDN dependencies. |

---

## Project structure

```
elvi/
├── package.json              root scripts (install:all, dev, build, seed)
├── README.md
├── client/                   React + Vite front end
│   ├── index.html
│   ├── vite.config.js        dev proxy /api → http://127.0.0.1:5000, build → ../server/public
│   ├── public/avatars/       23 default profile pictures (avatar-01.png … avatar-23.png)
│   └── src/
│       ├── api.js            API client + storage shim (token/user cache)
│       ├── App.jsx           routes
│       ├── context/          AuthContext, ToastContext
│       ├── components/       Navbar, SkyHero, PageHero, MediaCard, MyVault, SearchSuggest, …
│       ├── pages/            Home, Explore, Search, Title, Profile, Login, Register, NotFound
│       └── index.css         design system
└── server/                   Express + Mongoose API
    ├── .env.example          copy to .env and set MONGO_URI
    ├── src/
    │   ├── index.js          app entry, serves /api + built client
    │   ├── config.js         env config
    │   ├── db.js             MongoDB connection (Atlas-aware)
    │   ├── models/           User, Entry, Activity
    │   ├── routes/           auth, library, catalog
    │   ├── services/         catalog, recommendations
    │   ├── providers/        Cinemeta (IMDb) + AniList clients
    │   └── seed.js           demo account + 20 titles
    └── public/               built client (created by `npm run build`)
```

---

## API overview

```
GET    /api/health
POST   /api/auth/register            POST /api/auth/login
GET    /api/auth/me                  PATCH /api/auth/me            POST /api/auth/me/password
GET    /api/auth/avatars             23 default profile pictures
GET    /api/search?q=&type=          GET /api/trending             GET /api/discover?type=&genre=
GET    /api/media/:id                GET /api/genres
GET    /api/library                  POST /api/library             PATCH/PUT/DELETE /api/library/:id
GET    /api/library/stats            GET /api/library/status/:externalId
GET    /api/library/public/:username GET /api/library/feed         GET /api/library/recommendations
```

Auth is a Bearer JWT (`mv_token` in storage) issued by register/login and sent on every library call.

---

## Data model (MongoDB)

| Collection | Holds |
|---|---|
| `users` | username, email, bcrypt password hash, displayName, bio, **avatar**, favourite genres, isPublic, timestamps |
| `entries` | one per title in a vault: user, externalId (`imdb:tt…` / `anilist:…`), mediaType, status, rating /10, episodesWatched, favorite, notes, cached media snapshot |
| `activities` | recent-activity feed: user, type, title, poster, meta, timestamp |

Profile info (name, bio, **avatar picture**, genres, privacy) lives on the `users` document, so it persists in Atlas
across restarts and deployments.

---

## Notes

- **Metadata APIs are keyless** — Cinemeta (IMDb) and AniList are public and need no API keys. AniList calls are rate-limited.
- **External images** (posters from IMDb/AniList) are loaded from the public image services; if a request fails the UI falls back to inline SVG placeholders.
- **No `<form>` elements** in the UI — buttons + Enter key handlers — so the app keeps working inside sandboxed iframes/previews where native form submission is blocked.
- **Storage shim** — the client stores its token/user cache in `localStorage`, falling back to `window.name` where storage is blocked.
- **The demo seed** creates `demo / demo@elvi.app / demopass123` with 20 titles, ratings and progress. Run `npm run seed` again any time to reset it.

---

*Metadata by IMDb (via Cinemeta) and AniList. Built for storytellers.*
