# HotScan India

**Point your camera at a Hot Wheels car. Get its Indian market price in seconds.**

[hotscan.in](https://www.hotscan.in) · Progressive Web App · Android · iOS

India has one of the fastest-growing Hot Wheels collector communities in the world and
no price reference built for it. Collectors price cars off US eBay comparables that do
not reflect Indian retail or resale, and counterfeits circulate freely on local resale
platforms. HotScan closes both gaps: identify the casting, price it in rupees, and
flag likely fakes before money changes hands.

---

## Features

| Feature | Description |
|---|---|
| **Photo scan** | Identify casting, series, year, rarity, colour and wheel type from one photo |
| **Indian pricing** | Retail and collector ranges in INR rather than converted USD comparables |
| **Fake detector** | Authenticity check driven by base markings, with an explicit no-verdict path |
| **Deal check** | Enter an asking price and get a verdict on whether it is fair |
| **Collection** | Cloud-synced, with valuation, gain/loss against what you paid, duplicate markers and group-by-casting |
| **Wishlist** | Cars you are hunting; one tap moves a found car into the collection, or share it as an ISO list |
| **Sale list** | Mark cars for sale and share a WhatsApp-formatted list with condition and asking price |
| **Spend tracking** | Price paid and source per car, total and monthly spend, gain or loss |
| **Spotter's guide** | TH vs STH tells, an interactive fake-spotting checklist, condition grades |
| **Marketplace** | Listings with seller reputation, ratings and gated contact details |

## Stack

- **Frontend** — vanilla JavaScript (ES modules) built with Vite. No framework and no
  runtime dependency beyond Sentry. Fonts (Bricolage Grotesque, Schibsted Grotesk) are
  self-hosted through the bundle because the CSP allows no font CDN.
- **Static files** — anything that must exist at a fixed URL (`manifest.json`, `sw.js`,
  icons, `robots.txt`) lives in `public/`. Extra HTML pages are listed in
  `vite.config.js`. Files left in the repo root are not deployed.
- **Backend** — Vercel serverless functions in `api/`. Groq is proxied server-side so
  keys never reach the client. The proxy round-robins a key pool, enforces per-IP
  limits, and records scans for quota enforcement.
- **Data** — Supabase (Postgres, Auth, Storage) with row-level security throughout.
- **Vision** — Groq, `qwen/qwen3.8-27b`.
- **Native** — Capacitor wraps the same build for Android and iOS.
- **Monitoring** — Sentry for errors, Plausible for analytics.

## How a scan is priced

All pricing rules live in `shared/pricing.js`, imported by both the app and `api/prices.js`
and covered by `tests/unit/pricing.test.js`.

1. The vision model names the car and reports physical evidence (tyres, paint, packaging,
   base, TH logo). It is not asked for rarity or prices (`src/scan/prompts.js`).
2. Rarity is decided from that evidence in code (`src/scan/classify.js`): Premium needs
   rubber Real Riders, a metal base or a premium card. The brand never decides it.
3. Price sources, strongest first: community reports that fit the rarity (3 or more,
   outliers dropped), live Indian listings from a grounded web search, the built-in
   reference table (matched on name and rarity), then the typical range for the rarity.
4. `reconcile()` makes the result coherent: shelf price follows the MRP rules (Treasure
   Hunts sell at mainline MRP), and a collector price outside the rarity's limits is
   pulled back and labelled as adjusted.
5. The result card states which source was used and lets the collector set condition,
   which re-prices from the carded-mint figure.

Update `MAINLINE_MRP` and `BANDS` in that file when Mattel India revises prices.

## Repository layout

```
api/                      Serverless functions (Groq proxy, prices, Razorpay webhook)
shared/pricing.js         Pricing rules used by both the app and the price endpoint
src/
  scanner.js              Vision calls; all four scan modes
  collection.js           Collection state, cloud sync, valuation
  marketplace.js          Listings and seller reputation
  auth.js                 Supabase auth, profiles, avatars
  ui.js                   Page rendering and navigation
  guide.js                Spotter's guide checklist
  style.css               Design system (tokens, components, layout)
android/  ios/            Capacitor native shells
extension/                Chrome extension (separate from the web build)
tests/unit/               Vitest unit tests (pricing, price DB, fake check, utils, Razorpay)
tests/*.spec.js           Playwright smoke and model-health tests
supabase_migration.sql    Database schema and policies
```

## Running locally

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env` and add Supabase and Groq credentials. The app runs
without them, but scanning and cloud sync stay disabled.

```bash
npm run build         # production build
npm test              # unit tests (Vitest, offline)
npm run test:e2e      # Playwright smoke tests against the live site
npm run cap:android   # build and open in Android Studio
```

## Database

`supabase_migration.sql` is the schema of record. It is re-runnable: no section drops a
table, and running the whole file twice in a row on a fresh database reports no errors. Section 8 used to `drop table if exists listings` and recreate it,
which deleted every marketplace listing on a re-run; it now renames the old columns in place
(`user_id` → `seller_id`, `price_inr` → `price`, `phone` → `seller_phone`) and keeps the rows.

The only statements that delete rows are the retention purges: `scan_logs` older than
35 days (section 11) and `username_lookups` older than 1 day (section 21).

The file assumes a Supabase project: `auth.users`, `auth.uid()` and `storage.*` must already
exist. It creates `profiles` itself (section 5: one row per auth user, `id` referencing
`auth.users`) and adds any missing columns to an older table. Section 27 revokes access to the
legacy `public.upsert_profile(text, text, text)` only if that function exists; the file
deliberately does not create it, since nothing in the app calls it.

## Architecture notes

**Scanning is bound by tokens, not requests.** The vision model's ceiling is tokens per
minute. A batch pays the system prompt once instead of once per photo, which is why
multi-photo scans go out as a single request. `max_tokens` is *reserved* against that
ceiling rather than billed on actual output, so it is held flat rather than scaled with
batch size, and batches use smaller images than single scans because vision cost scales
with image area. A `413` triggers a split-and-retry; a `429` does not, because waiting
cannot fix a request that is simply too large.

**Collection sync omits image data by default.** Thumbnails are fetched on the first
sync of a session and backfilled per row afterwards, so the periodic poll does not
re-download the entire collection.

**Marketplace views run as the caller.** Rows are governed by RLS and columns by
grants, so `seller_phone` is unreadable both through the view and by direct query.
Buyers obtain it through a `SECURITY DEFINER` RPC that requires authentication.

## Known limitations

These are stated plainly because they affect how the product behaves today.

- **Free-tier vision quota is the binding constraint on scale.** At 8,000 tokens per
  minute shared across all users, roughly four scans per minute are possible in total.
  A paid tier is required before meaningful traffic.
- **Prices are AI estimates**, labelled as such in the app. Community-submitted sale
  prices are collected but not yet used to correct them.
- **The fake detector is an opinion, not an authentication.** It declines to return a
  confident verdict unless the car's base is in frame.

## Licence

All rights reserved. No licence is currently granted for reuse or redistribution.
