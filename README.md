# Modpool

**Pool money, get mods built.** All-or-nothing crowdfunding for game mods and in-game items on the [Fiber Network](https://github.com/nervosnetwork/fiber) (CKB). Every pledge is a Fiber **hold invoice**: the money is locked, not spent. If the goal is reached by the deadline, every pledge settles and the creator is paid. If it's missed, every hold is cancelled and backers get their money back in about 120 ms.

The item being funded is built in front of you on a 3D **assembly bench**. Each real pledge lands as an energy comet and a holographic part flies into place. At the goal, the parts lock together with a settlement burst and the finished item spins in a showcase pose. If the deadline passes first, the parts are ejected, the room dims and a refund ticker runs.

![bench](docs/shots/campaign-showcase.png)

## The problem

Mod communities run on many small backers, and many creators can't use Stripe or PayPal at all (age, region, or a platform that bans their content type). Cards also make small pledges uneconomic: fixed fees eat a big share of a 2-unit pledge, and refunding a failed campaign costs money again. Existing crowdfunding is custodial: a platform holds the money and decides.

## Audience

- **Game-mod creators** who want to fund one concrete thing ("10 new swords", "a shield set", "a mining rework") from their community, and can't, or don't want to, go through a card processor.
- **Backers** who'll chip in a little if they're sure it comes back when the project doesn't happen.

## How it works

1. **Pledge.** The creator's node issues a hold invoice for `sha256(K)`, where K is a fresh random secret. The backer pays it. The funds are now locked in the channel (`Received`), and the creator can't claim them without K.
2. **Goal reached.** The server reveals each K (`settle_invoice`). Every hold settles (`Paid`) and the creator is paid.
3. **Deadline missed.** The server cancels each hold (`cancel_invoice`). Every payment fails back to the backer (`Cancelled`), with no chargebacks and no fees to claw back.

Settled and cancelled pledges are fully independent per invoice (EVIDENCE.md test c).

**Optional: backer-approved release.** A creator can choose *Backers approve release* when starting a campaign. Reaching the goal then doesn't settle anything. The campaign enters `approving`, every pledge stays `Received` (locked), and the creator is paid only when backers holding a **strict majority of the held amount** approve within the approval window. No majority in time means every hold is cancelled. The live e2e checks on node C that the invoices are still `Received` during the vote (EVIDENCE.md, cases C and D).

## The hard thing

**Real conditional settlement across N independent hold invoices, driving the scene from real invoice states.**

One campaign = N separate hold invoices from N backers. They must be settled together or cancelled together, with no half-states left behind. Nodes can be slow, RPCs fail, payments land late. Modpool handles this with:

- **A pure state machine** (`src/lib/machine.ts`). Pledges mirror Fiber's invoice status (`Open → Received → Paid | Cancelled | Expired`), final states are sticky, and the campaign decision is all-or-nothing.
- **A reconcile loop** (`src/lib/engine.ts`). It polls every live invoice on the creator node, advances campaigns, and **retries settle/cancel with backoff until every pledge reaches a final state**. Late pledges on a settled campaign are still settled; stale unpaid invoices are withdrawn.
- **The scene takes no orders from timers.** The server pushes a snapshot over **server-sent events** after every real invoice-state change. The bench diffs pledge states: `Received` → a comet and a docking part; campaign `settling` → lock and burst; `refunding` → eject, plus a refund comet per `Cancelled` pledge.

Things we found and designed around (details in EVIDENCE.md):

- fnn caps a channel at **125 in-flight TLCs**, so a campaign holds at most **100** pledges per channel.
- After hundreds of cancelled payments, `send_payment` pathfinding started refusing amounts ≥ ~0.1 CKB on a healthy direct channel. Live pledges therefore pay over an **explicit one-hop route** (`build_router` + `send_payment_with_router`).
- `cancel_invoice` **does** work on a `Received` hold invoice in v0.10.1 (the RPC docs say `Open` only). The refund path relies on this, and it is tested.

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
| Latency numbers shown on the home page | **Measured** (EVIDENCE.md 0g) | Same measured numbers |
| Backer approval votes | Real rule in the engine; approvals gate real `settle_invoice` calls. **No backer auth**: anyone on the page can approve for a listed pledge | Simulated |
| Creator page totals | Sums of real invoice states (`Paid` = settled to the creator) | Simulated |

Demo mode shows a **"Simulated"** badge in the header, on the stage, on the pledge box and on the demo controls. Live mode shows **"Live · Fiber testnet, real hold invoices"** with the node status.

## Trust assumption

**The Modpool server is trusted to follow the published rule.** It generates and holds every pledge's preimage K (in SQLite), and it alone decides to settle (goal reached) or cancel (deadline missed). Backers are protected against the creator: the creator can't take funds without the server revealing K. But a malicious server could settle a failed campaign, or reveal K early. Ways to reduce this trust later include backer-held secrets and threshold or escrowed preimages. Backer-approved release (built) moves the *release decision* to backers, but the server still holds K and enforces the vote, and the demo has no backer accounts, so approvals aren't authenticated. Hold invoices also have a hard upper bound: a hold can't outlive its TLC expiry (≤ 14 days), so funds are never locked forever.

## Run it

Requirements: Node 20+, and for live mode, two fnn v0.10.1 nodes with a funded channel (see EVIDENCE.md, Stage 0).

```bash
npm install

# Demo mode (default): simulated pledges, no nodes needed. http://localhost:3100
scripts/serve.sh build && scripts/serve.sh start
# or: npm run dev

# Live mode: real fnn nodes. http://localhost:3200
scripts/nodes.sh start           # starts fnn B (backer, :8237) and C (creator, :8247)
MODE=live scripts/serve.sh build && MODE=live scripts/serve.sh start

# Tests
npx vitest run                                # state machine + engine
node scripts/live-e2e.mjs http://localhost:3200   # live: one campaign settled, one refunded, verified on both nodes
node scripts/shots.mjs http://localhost:3100      # headless screenshots into docs/shots
```

The single switch is `NEXT_PUBLIC_MODPOOL_MODE=live|demo` (see `.env.example`). Live mode also reads `FNN_CREATOR_RPC`, `FNN_BACKER_RPC` and `MODPOOL_DB`.

For the video: `/c/<id>?stage` renders the bench full-screen with its HUD and no panel. On any campaign page, **Demo controls → Fire to goal / Fire 3 small / End deadline** (in live mode these fire **real** pledges from node B).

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
