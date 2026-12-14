# FTD Analytics — Team Fighters

Upload a PUBG Mobile team-result screenshot → a vision model reads it → records are saved to Supabase → dashboard, profiles and Excel update.

## Status (be aware of this before relying on it)

| Part | State |
|---|---|
| Core logic: alias matching, parsing, balanced contribution, stats, duplicate detection, confidence rules | **Written and tested: 27 passing tests** (`npm test`, no install needed) |
| SQL schema, RLS, atomic save function, storage policies | Written, **not yet run against a real Supabase project** |
| Vision OCR, upload pipeline, API routes, all pages, Excel export | Written, **not yet run**: no `npm install`, Supabase project or API key was available when this was built |
| Real-screenshot accuracy | **Not tested.** The reference screenshot was not provided. The reference-match test uses hand-typed model output built from your table; it checks the pipeline *after* OCR, not OCR itself |
| Deployment | **Not done.** No URL exists yet |
| Native Excel charts | **Not included.** ExcelJS cannot create them. Charts are in the web dashboard; sheets are chart-ready |

Expect a few typing/build errors on first `npm run typecheck` / `npm run build`; fix them before deploying.

## Setup

1. `npm install`
2. Create a Supabase project. In the SQL editor run `supabase/migrations/001_schema.sql`, then `supabase/migrations/002_seed.sql` (each file ends with `-- END OF FILE`; if your paste doesn't, it was cut off, so copy again). Both are safe to run twice.
3. Supabase → Authentication → create your users (email + password). Disable public sign-ups.
4. Authorise users: in the SQL editor
   `insert into team_members (user_id, role) select id, 'owner' from auth.users where email = 'you@example.com';`
   (use `'member'` for others; only owners can delete matches/aliases).
5. `cp .env.example .env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Project Settings → API
   - `SUPABASE_SERVICE_ROLE_KEY`: same page. **Server only; never expose.**
   - `ANTHROPIC_API_KEY`: console.anthropic.com. The vision model is billed per image.
6. `npm run dev`, sign in, open **Upload Match**.

## First real test (do this before trusting any numbers)

Upload your reference screenshot. Open the match and compare every cell with the screen. Expected: Erangel, #4/20, Deathcore 0/0/18/11.3m/0/37.9, Eqnox 1/0/172/20.5m/10/56.9, DemiGod 0/0/98/20.6m/84/54.8, Wish 0/0/178/10.9m/14/45.5. Porag and StatisQ must have no row. Report any mismatch.

## Deploy (Vercel)

Push to GitHub → import in Vercel → add the four environment variables → deploy. Upload route allows up to 120 s (`maxDuration`; confirm your Vercel plan permits it).

## Players are dynamic

Settings → **Players**: add, rename, switch Core/Tryout, retire/restore. Renaming keeps all history (profiles are tied to an id, not the name). If someone changes their in-game name, a new tryout profile appears automatically on their next screenshot; use **Merge** to fold it into the real player. The seed file is only a convenience; every name in it can be changed in the app.

## Adding / changing aliases

Settings → In-game name aliases → pick the player, type the exact in-game name, Add. Porag and StatisQ have no alias yet; add theirs before they appear in screenshots (otherwise their rows are saved as "unassigned" and can be fixed later; the IGN is then remembered).

## How things are decided

- **Balanced contribution** = (damage share + elimination share) / 2 over players visible in that match. If team eliminations are 0 it uses damage share only (and vice versa); both 0 → unavailable. Shares sum to 100%. Not a PUBG rating.
- **Consistency** = 1 − (std-dev ÷ mean) of damage, needs ≥ 3 matches. FTD measure, not official.
- **Top contributor** on the dashboard = highest average balanced contribution.
- **Zero vs missing vs absent vs uncertain**: confirmed 0 is stored as 0; unreadable = NULL + `missing`; low-confidence = NULL in stats + `uncertain` (flagged for correction); absent players get no row. Averages/totals ignore NULLs.
- **Confidence tiers** (`src/lib/core/confidence.ts`): ≥0.90 high, ≥0.70 medium, below low. Any uncertain field or failed sanity check (e.g. eliminations with 0 damage, rating > 100) → NEEDS CORRECTION. Medium or a missing column/map/placement → PARTIALLY PROCESSED. Unreadable screen → FAILED. All are saved with the original screenshot, except FAILED, which saves only the screenshot and error.
- **Duplicates**: identical file bytes (SHA-256) and identical match fingerprint (map + placement + every player's core stats) are both blocked; the DB enforces the fingerprint uniquely and never overwrites an existing match.
- **Multiple screenshots** are processed one request each, in order, so progress is real and one failure cannot block the others. Different stats are never merged. Core logic can flag a cropped copy of the same match as "uncertain" (`relate()`), but the current upload route does not yet use that to mark `provisional`; it simply saves it as its own match.

## Tests

- `npm test`: core logic (runs with Node 22.6+, no install).
- `npm run test:integration`: Excel workbook structure (needs `npm install`).
- Not covered: OCR against real screenshots, database persistence, API routes, UI.

## Known gaps

- No Excel-native charts; no Tesseract fallback (vision API only); `provisional` flag not yet set automatically; the survival column is assumed to be in minutes.
