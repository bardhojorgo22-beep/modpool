# Modpool

**Pool money, get mods built.** All-or-nothing crowdfunding for game mods on the [Fiber Network](https://github.com/nervosnetwork/fiber) (CKB), where every pledge is a Fiber **hold invoice**.

**▶ [Hosted demo: modpool.vercel.app](https://modpool.vercel.app)** (simulated pledges, clearly badged) · **[Live-node evidence: EVIDENCE.md](EVIDENCE.md)** · MIT

![Modpool assembly bench: pledges dock as parts, the goal locks and settles, a missed deadline ejects and refunds](docs/shots/hero.gif)

<sub>Captured from demo mode (simulated pledges; note the "Simulated" badges). The same scene runs from real invoice states in live mode, shown [below](#live-mode-on-real-fiber-nodes).</sub>

Creators post one concrete goal ("10 new swords", "a mining rework"). Backers pledge small amounts, and each pledge is a hold invoice on the creator's Fiber node, so the money is **locked in the channel, not spent**. When the goal is reached by the deadline, the server reveals every pledge's secret and all holds settle to the creator. When the deadline is missed, every hold is cancelled and the funds go straight back. There are no refund requests and no chargebacks. The Modpool server holds each pledge's preimage and decides settle or cancel, but it never takes custody of funds beyond the hold invoices themselves (see [trust assumption](#trust-assumption-and-known-limits)). While it happens, the funded item assembles on a 3D bench that is driven by the real invoice states: a part docks for each `Received` pledge, the item locks on settlement, and parts eject on refund.

### What has been demonstrated on real nodes (fnn v0.10.1, CKB testnet)

All results below are **self-measured, two local nodes, see EVIDENCE.md**. Nobody else has reproduced them yet.

| | Result | Source |
|---|---|---|
| Live end-to-end through the app: **A** goal reached → all settled · **B** deadline missed → all refunded · **C** backer vote reaches a majority → all settled · **D** 50% is not a majority → all refunded | **4/4 PASS** (self-measured, two local nodes, see EVIDENCE.md), each hash checked on both nodes | [EVIDENCE.md, stretch run](EVIDENCE.md#stage-1-stretch-approval-mode-fresh-clone-run-pass) |
| Hold invoice: settle · cancel after `Received` · 3 invoices resolving independently | **PASS** (self-measured, two local nodes, see EVIDENCE.md) | [EVIDENCE.md, 0d–0f](EVIDENCE.md#0d--0e--0f-hold-invoice-tests) |
| Pledge locked (pay → `Received`) / settled / refunded, p50 | **127 ms / 34 ms / 119 ms** (self-measured, two local nodes, see EVIDENCE.md) | [EVIDENCE.md, 0g](EVIDENCE.md#0g-latency-and-throughput-2-local-nodes-direct-channel) |
| Unit tests (state machine + engine) | **32/32 pass** | `npx vitest run` |

The latencies were measured between **two local nodes over one direct channel** (N=20 sequential pledges at 0.1 CKB). They are not multi-hop or public-network figures.

## Real vs mocked

| Part | Live mode | Demo mode (hosted page) |
|---|---|---|
| Hold invoices (create / settle / cancel) | **Real**: fnn v0.10.1 creator node C, CKB testnet | **Simulated** in the browser (`SimAdapter`), using latencies measured on real nodes |
| Backer payment | **Real**: local fnn node B pays over a direct testnet channel | **Simulated** |
| Invoice states driving the 3D scene | **Real**, polled from node C and pushed over SSE | Simulated states, same state machine |
| Settlement / refund logic, reconcile loop | Real code (`CampaignEngine`) | Same code, run in the browser |
| Campaigns, pledges | SQLite on the server | In memory, per browser tab |
| Seed campaigns | Real campaigns, no pledges | Pre-filled with simulated pledges |
| Home-page hero animation | **Simulated preview loop** (labelled) | **Simulated preview loop** (labelled) |
| Backer identity / wallet | Handle only; payments come from node B | Handle only |
| Latency numbers shown on the home page | **Self-measured, two local nodes, see EVIDENCE.md** (0g) | Same self-measured numbers |
| Backer approval votes | **Simulated / unauthenticated (voter identity is the next step).** Anyone on the page can cast a vote for a listed pledge. The majority rule and the settle/cancel it triggers do run on real invoices (live e2e cases C and D). See [limits](#trust-assumption-and-known-limits) | Simulated / unauthenticated (voter identity is the next step) |
| Creator page totals | Sums of real invoice states (`Paid` = settled to the creator) | Simulated |

Demo mode shows a **"Simulated"** badge in the header, on the stage, on the pledge box and on the demo controls. Live mode shows **"Live · Fiber testnet, real hold invoices"** with the node status.

## The hard thing

**Conditional settlement across N independent hold invoices, with the scene driven by real invoice states.**

One campaign means N separate hold invoices from N backers. They must all settle or all cancel, with no half-states left behind, even though nodes can be slow, RPCs can fail and payments can land late.

- **A pure state machine** (`src/lib/machine.ts`). Pledges mirror Fiber's invoice status (`Open → Received → Paid | Cancelled | Expired`). Final states are sticky, and the campaign decision is all-or-nothing.
- **A reconcile loop** (`src/lib/engine.ts`). It polls every live invoice on the creator node, advances campaigns, and **retries settle/cancel with backoff until every pledge reaches a final state**. Late pledges on a settled campaign are still settled, and stale unpaid invoices are withdrawn.
- **The scene takes no orders from timers.** After every real invoice-state change, the server pushes a snapshot over server-sent events. The bench compares pledge states with the previous snapshot:
  - `Received` → a comet and a docking part
  - campaign `settling` → lock and burst
  - `refunding` → eject, plus a refund comet per `Cancelled` pledge

Found on real nodes and designed around (details in EVIDENCE.md):

- fnn caps a channel at **125 in-flight TLCs**: a 130-pledge burst held only 116. Modpool caps each campaign at **100 held pledges**.
- After about 350 cancelled payments, `send_payment` pathfinding refused amounts ≥ ~0.1 CKB on a healthy direct channel. Live pledges therefore pay over an **explicit one-hop route** (`build_router` + `send_payment_with_router`).
- `cancel_invoice` **does** work on a `Received` hold invoice in v0.10.1, although the RPC docs say `Open` only. The refund path relies on this, and it is tested.

**Optional: backer-approved release.** A creator can choose *Backers approve release*. Reaching the goal then settles nothing. The campaign enters `approving` with every pledge still `Received` (locked). The creator is paid only if backers holding a **strict majority of the held amount** approve within the window; otherwise every hold is cancelled. Live e2e case C checks on node C that the invoices are still `Received` during the vote.

## Trust assumption and known limits

- **The Modpool server is trusted to follow the published rule.** It generates and stores every pledge's preimage K (in SQLite), and it alone decides to settle (goal reached) or cancel (deadline missed). Backers are protected against the *creator*, who can't take funds without K. They are not protected against a *malicious server*, which could settle a failed campaign or reveal K early. Ways to reduce this trust later are backer-held secrets and threshold or escrowed preimages.
- **Approvals are not authenticated.** There are no backer accounts, so anyone on the page can approve on behalf of a listed pledge. The engine enforces the majority-by-amount rule, but voter identity (signatures or keys per backer) is the next step. The UI labels this too.
- **Funds can't be locked forever.** A hold can't outlive its TLC expiry (≤ 14 days), so campaign deadlines are capped at 13 days.
- **One backer node.** In live mode every pledge is paid by local node B; there is no backer wallet integration yet.

## Live mode on real Fiber nodes

![Live mode: real pledges from node B assembling the pickaxe, then settled](docs/shots/live-pair.jpg)

<sub>Live mode at localhost:3200: pledges fired from the page as real hold invoices paid by node B, then settled from SSE snapshots (DEVLOG, 03:15–03:20).</sub>

## Run it

Requirements: Node 20+. For live mode you also need two fnn v0.10.1 nodes with a funded channel (see EVIDENCE.md, Stage 0).

```bash
npm install

# Demo mode (default): simulated pledges, no nodes needed. http://localhost:3100
scripts/serve.sh build && scripts/serve.sh start
# or: npm run dev

# Live mode: real fnn nodes. http://localhost:3200
scripts/nodes.sh start           # fnn B (backer, :8237) and C (creator, :8247)
scripts/nodes.sh status
MODE=live scripts/serve.sh build && MODE=live scripts/serve.sh start

# Tests
npx vitest run                   # state machine + engine (32 tests)
npm run live:e2e                 # live cases A-D against :3200, verified on both nodes (~50 s)
node scripts/shots.mjs http://localhost:3100   # headless screenshots into docs/shots
```

A single switch selects the mode: `NEXT_PUBLIC_MODPOOL_MODE=live|demo` (see `.env.example`). Live mode also reads `FNN_CREATOR_RPC`, `FNN_BACKER_RPC` and `MODPOOL_DB`. The hosted demo is a plain `next build` with no environment variables. Its API routes are not used, because the engine runs in the browser.

Two shortcuts for recording:
- `/c/<id>?stage` renders the bench full-screen.
- On any campaign page, **Demo controls → Fire to goal / Fire 3 small / End deadline** (hotkeys F / S / E). In live mode these fire **real** pledges from node B.

## Why this needs Fiber

Mod communities run on many small backers, and many creators can't use Stripe or PayPal at all (age, region, or a platform that bans their content type). *This is a hypothesis about the target audience, not something we measured.* Cards make small pledges uneconomic: fixed fees eat a large share of a 2-unit pledge, and refunding a failed campaign costs money again. Existing crowdfunding is also custodial: a platform holds the money and decides. With Fiber, a pledge is one off-chain hold invoice and a refund is a cancel. Funds stay locked in the backer's channel until the hold settles or is cancelled. The Modpool server holds the preimages and makes that decision, but it never takes custody of the funds.

**For** game-mod creators who want to fund one concrete thing from their community, and for backers who'll chip in if they're sure the money comes back when the project doesn't happen.

## Architecture

```
src/lib/types.ts          domain types
src/lib/machine.ts        pure pledge/campaign state machine
src/lib/engine.ts         CampaignEngine: pledges -> hold invoices, reconcile loop, events
src/lib/fiber/fnn.ts      live adapter: fnn JSON-RPC (explicit-route payments)
src/lib/fiber/sim.ts      demo adapter: in-browser simulation
src/lib/store/            MemoryStore (demo/tests), SqliteStore (live)
src/server/runtime.ts     live singleton: SQLite + fnn + loop
src/app/api/...           REST + SSE (live only), incl. /approve
src/app/creator/[name]    creator page: campaigns + settled/locked totals
src/client/data.ts        one DataSource for the UI: live (fetch + SSE) or demo (in-browser engine)
src/scene/                three.js bench: procedural items, shaders, particles
```

All item models (sword, shield, staff, pickaxe) are built procedurally from three.js primitives, with no downloaded assets.

## License

MIT
