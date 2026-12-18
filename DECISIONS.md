# DECISIONS

Calls made while working autonomously overnight (2026-12-18). Each one can be reversed; the reason is given so you can judge.

| # | Decision | Why |
|---|---|---|
| 1 | **Settle the moment held funds reach the goal**, not at the deadline. Pledges that arrive after that are still settled (reconcile rule), and unpaid invoices are withdrawn. | It makes the moment the video needs: goal hit, lock, settle burst. Holding everything until the deadline would add an awkward wait. Kickstarter-style "collect at deadline" is a one-line change in `decideCampaign` if you prefer it. |
| 2 | **Demo mode runs the same `CampaignEngine` in the browser** with a `SimAdapter`. It does not use a server. | Vercel serverless instances don't share memory, so SSE plus in-memory state would break when hosted. In the browser, the hosted demo needs no backend at all and uses exactly the same state machine. |
| 3 | **Simulated latencies use the p50 values measured in EVIDENCE.md** (hold 127 ms, settle 34 ms, cancel 119 ms, with jitter). | The demo then moves at the speed the real thing moves, and the numbers are honest. |
| 4 | **Live-mode backer wallet = local fnn node B**, paying over an explicit one-hop route. The Pledge button and "Fire to goal" make B pay real testnet hold invoices. | There's no browser Fiber wallet to integrate overnight. The UI and README say plainly that B is the local backer node. |
| 5 | **Single env switch `NEXT_PUBLIC_MODPOOL_MODE=live\|demo`** (default `demo`), with separate build dirs (`.next` / `.next-live`) so both can coexist. `scripts/serve.sh` wraps it. | Your requirement: one switch. A `NEXT_PUBLIC_` variable is inlined at build time, so the mode is fixed per build. |
| 6 | **Live seeds are capped at 40 CKB goals**, and live seeds have **no pledges**. Every live pledge is real. | Saves channel liquidity (B has ~1,350 CKB), and avoids showing fake data in live mode. |
| 7 | **Home hero runs a separate "Preview loop" engine** (always simulated, labelled *Preview loop · simulated* in both modes). It never touches the campaign list or the nodes. | It makes the first 5 seconds of the home page show an assembly → settlement without any click. It's clearly labelled. |
| 8 | **Deadlines are limited to 20 s … 13 days.** The invoice `final_expiry_delta` = clamp(deadline + 2 h, 16 h, 14 d). | fnn's minimum TLC expiry is 16 h and its maximum is 14 days. Funds must stay held until the deadline. |
| 9 | **Unpaid invoices are withdrawn after 5 minutes** (`OPEN_TTL_MS`). | They shouldn't be payable into a campaign slot forever. |
| 10 | **Demo controls ("Fire to goal", "Fire 3 small", "End deadline") are visible on every campaign page**, inside a dashed box labelled *Demo controls*. In live mode they fire **real** pledges from node B, and the box says so. "End deadline" moves the deadline to now; the normal refund path then runs. | You asked for a video control. Labelling it keeps it honest. |
| 11 | **better-sqlite3 v11**, not v13. | v13 segfaulted on Node 20.19 here (`Segmentation fault` on a `select 1`). v11.10.0 works. |
| 12 | **The scene is plain three.js** (no react-three-fiber), with an EffectComposer (bloom + custom vignette/grain), a Reflector floor under a shader overlay, and RoomEnvironment for metal reflections. | Full control over the frame loop and post chain, and fewer dependencies. |
| 13 | **"Settled" in the UI = Fiber `Paid`.** Pledge badges read *Invoice open / Held / Settled / Refunded / Withdrawn / Expired*. A cancelled pledge that was never paid shows *Withdrawn*, not *Refunded*. | Fiber's status names aren't backer language. The mapping is shown in the README. |
| 14 | **Headless screenshots use the cached Playwright Chromium (rev 1259)** via `executablePath`, with SwiftShader WebGL. They set `window.__benchMaxDt = 0.4` so animations keep real-time positions at about 5 fps. | The installed Playwright wanted rev 1260, which would mean a 150 MB download. The cached one works. Real browsers keep the 50 ms clamp. |
| 15 | **Server-side API routes return 404 in demo builds.** | A demo deployment never touches SQLite or fnn. |
| 16 | **The campaign cap is checked against open + held pledges** (100), not all-time pledges. | The fnn limit is on in-flight TLCs; settled or refunded pledges free their slot. |
