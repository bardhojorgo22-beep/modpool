# MORNING: status for when you wake up

_Last updated 03:42 Tirana._

## TL;DR
- **Stage 1 is feature-complete.** Live and demo modes both work from a single switch.
- **The live end-to-end passed on real nodes:** one campaign settled, one refunded, each verified independently on both fnn nodes (EVIDENCE.md).
- **The 3D bench** assembles from real invoice states, locks with a gold settlement burst, and ejects and dims on refund.
- **24 unit tests pass.**
- **Stretch is merged.** Backer-approved release (funds stay locked at goal until a majority by amount approves; no majority → refund) and a creator page. Merged only after a fresh-clone run passed: 32 tests, both builds, and live e2e A/B/C/D all PASS.
- **Nothing is pushed or deployed.** All work is committed on `main` in `~/Projects/modpool`.

## Status by step
| # | Step | Status |
|---|---|---|
| 1 | Scaffold (Next 16, Tailwind 4, TS, SQLite, three.js), Fiber client, campaign service, pledge state machine | ✅ |
| 2 | Backend: create campaign/pledge (1 hold invoice each), poll states, settle at goal, cancel at deadline, reconcile loop, SSE | ✅ |
| 3 | 3D assembly bench: procedural sword/shield/staff/pickaxe, holo parts, comets per real `Received`, ring, lock + burst + showcase, eject + dim + refund ticker | ✅ |
| 4 | Campaign page (goal, progress, countdown, presets, live feed with state badges), list page, new-campaign page | ✅ |
| 5 | LIVE (real fnn) and DEMO (simulated, "Simulated" badges everywhere) behind one switch | ✅ |
| 6 | Seeds (4 campaigns, one per item) + demo controls (Fire to goal / Fire 3 small / End deadline) + hotkeys F/S/E | ✅ |
| 7 | Unit tests (24) + live e2e (settle + refund) with real output in EVIDENCE.md | ✅ |
| 8 | Mid-point visual check with headless screenshots (`docs/shots/`) | ✅ first pass failed, fixed, then passed (see DEVLOG) |
| 9 | Stretch (`stretch` branch → merged after a fresh-clone run) | ✅ backer-approved release (live-tested), ✅ creator page `/creator/<name>`, ✅ per-pledge comets/labels, ✅ items per campaign, ✅ "Why Fiber" panel (home). ❌ milestone release skipped (DECISIONS #17) |

## Run the demo
```bash
cd ~/Projects/modpool
scripts/nodes.sh status                 # fnn B :8237, C :8247 (start with: scripts/nodes.sh start)

# LIVE (for the video): real hold invoices, http://localhost:3200
MODE=live scripts/serve.sh build && MODE=live scripts/serve.sh start

# DEMO (what Vercel will host): simulated, http://localhost:3100
scripts/serve.sh build && scripts/serve.sh start
```
**Video tips**
- **Clean full-screen bench:** open `http://localhost:3200/c/<id>?stage`, then press **F** (fire 7 real pledges to the goal), **S** (3 small pledges) or **E** (end the deadline → real refunds).
- **Fresh campaigns:** create them at `/new`. Use the deadline presets (2 min / 10 min) for a refund shot.
- **Seeded live campaigns:** `arc-9-blades`, `bastion-mk2`, `conduit-staff`, `deepcore-pick` (goals capped at 40 CKB).
- **Approval shot:** the `bastion-mk2` campaign in **demo** mode uses approval release. Press F → the goal is held and "Backers vote" appears → press A → it settles. In live mode, create one at `/new` with "Backers approve release".
- **Clean live list for the video:** start live on a fresh DB, which reseeds the 4 campaigns: `MODE=live scripts/serve.sh stop; MODPOOL_DB=./data/video.db MODE=live scripts/serve.sh start`. The default live DB has old e2e campaigns in its list.
- **Proof:** `node scripts/live-e2e.mjs` runs 4 cases (settle, refund, approval→settle, approval lapse→refund), each verified on both nodes. It takes about 50 s.
- **Liquidity:** `node scripts/refill.mjs 50` moves 50 CKB from C back to B.

## Screenshots
`docs/shots/`:
- `home-0*.png`: hero at 0.6 / 1.2 / 2 / 4 / 5.4 / 7.5 s
- `campaign-*.png`: fill → goal → showcase
- `refund-*.png`: eject → everyone refunded
- `stage-*-{building,funded}.png`: all 4 items
- `live-*.png`: live mode, real pledges
- `approval-{voting,sparks,funded}.png`: backer-approved release

## Needs you
1. **GitHub push.** The repo is local only. Create the `modpool` repo, then `git remote add origin … && git push -u origin main`.
2. **Vercel deploy (demo mode).**
   - Import the repo with env `NEXT_PUBLIC_MODPOOL_MODE=demo` (the default; no other env needed).
   - API routes return 404 in demo, and the page runs the engine in the browser.
   - Build command `next build`, Node 20+.
   - `better-sqlite3` is a dependency but is only loaded by the live API routes.
3. **Record the video** in live mode (see tips above).
4. **Devpost/CKBoost submission text.** The README has problem, audience, the hard thing, and the real-vs-mocked table.

## Biggest risks (top 3 + one more)
1. **Vercel build with `better-sqlite3` (native).** It's now in `optionalDependencies`, so a failed native install won't fail `npm install`. Its addon loads only when a database is opened, which demo mode never does. It's still untested on Vercel itself: check the first deploy log.
2. **Channel liquidity / pathfinding.**
   - B has ~1,350 CKB. Each funded live campaign moves its goal (≤ 40 CKB) to C.
   - Live pledges use explicit routes, because pathfinding broke after many cancels.
   - If B runs low, C can pay B back: `node scripts/refill.mjs` (see below) or a keysend.
3. **Approvals aren't authenticated** (no backer accounts). This is labelled in the UI and the README. If a judge asks, the answer is that the engine enforces the rule, and identity or signatures are the next step.
4. **Judges only see the hosted demo (simulated).** The "real" story lives in the video, EVIDENCE.md and the live e2e logs. Make sure the video shows the LIVE badge, and the feed or a node terminal flipping to Settled/Refunded.
