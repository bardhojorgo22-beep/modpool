# MORNING: status for when you wake up

_Draft written at 03:22 Tirana; updated through the night (see the bottom for the last update)._

## TL;DR
- **Stage 1 is feature-complete.** Live and demo modes both work from a single switch.
- **The live end-to-end passed on real nodes:** one campaign settled, one refunded, each verified independently on both fnn nodes (EVIDENCE.md).
- **The 3D bench** assembles from real invoice states, locks with a gold settlement burst, and ejects and dims on refund.
- **24 unit tests pass.**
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
| 9 | Stretch (separate branch) | see below |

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
- **Proof:** `node scripts/live-e2e.mjs` prints the settle and refund run with node-side verification.

## Screenshots
`docs/shots/`:
- `home-0*.png`: hero over the first 8 s
- `campaign-*.png`: fill → goal → showcase
- `refund-*.png`: eject → everyone refunded
- `stage-*-{building,funded}.png`: all 4 items
- `live-*.png`: live mode, real pledges

## Needs you
1. **GitHub push.** The repo is local only. Create the `modpool` repo, then `git remote add origin … && git push -u origin main`.
2. **Vercel deploy (demo mode).**
   - Import the repo with env `NEXT_PUBLIC_MODPOOL_MODE=demo` (the default; no other env needed).
   - API routes return 404 in demo, and the page runs the engine in the browser.
   - Build command `next build`, Node 20+.
   - `better-sqlite3` is a dependency but is only loaded by the live API routes.
3. **Record the video** in live mode (see tips above).
4. **Devpost/CKBoost submission text.** The README has problem, audience, the hard thing, and the real-vs-mocked table.

## Biggest risks
1. **Vercel build with `better-sqlite3` (native).** It should install from prebuilt binaries, and demo mode never loads it. If the Vercel build fails on it, move it to `optionalDependencies` or remove it from the demo deploy.
2. **Channel liquidity / pathfinding.**
   - B has ~1,350 CKB. Each funded live campaign moves its goal (≤ 40 CKB) to C.
   - Live pledges use explicit routes, because pathfinding broke after many cancels.
   - If B runs low, C can pay B back: `node scripts/refill.mjs` (see below) or a keysend.
3. **Judges only see the hosted demo (simulated).** The "real" story lives in the video, EVIDENCE.md and the live e2e logs. Make sure the video shows the LIVE badge, and the feed or a node terminal flipping to Settled/Refunded.
