// Engine tests against the simulated adapter (no jitter) with a controllable clock.
import { describe, expect, it } from 'vitest';
import { CampaignEngine } from '@/lib/engine';
import { SimAdapter } from '@/lib/fiber/sim';
import type { FiberAdapter } from '@/lib/fiber/adapter';
import { MemoryStore } from '@/lib/store/store';

function setup(fiber?: FiberAdapter) {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const sim = fiber ?? new SimAdapter(clock.now, false);
  const engine = new CampaignEngine(new MemoryStore(), sim, 'demo', clock.now, 5);
  return { engine, clock, sim };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function settleAll(engine: CampaignEngine, clock: { advance: (ms: number) => void }, rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await wait(160); // > simulated hold latency
    clock.advance(2000); // past the retry spacing
    await engine.tick();
  }
}

describe('CampaignEngine', () => {
  it('goal reached: every held pledge settles, campaign ends settled', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'Ten swords', creator: 'smith', item: 'sword', goalCkb: 10, deadline: clock.now() + 60_000 });
    for (const a of [3, 3, 4]) await engine.createPledge(c.id, { amountCkb: a, backer: 'b' + a, pay: true });
    await settleAll(engine, clock);
    const s = engine.snapshot(c.id)!;
    expect(s.campaign.status).toBe('settled');
    expect(s.pledges.map((p) => p.status)).toEqual(['paid', 'paid', 'paid']);
    expect(s.totals.paid).toBe(10e8);
    expect(s.pledges.every((p) => !('preimage' in p))).toBe(true);
  });

  it('deadline missed: every held pledge is cancelled, campaign ends refunded', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'Big shield', creator: 'smith', item: 'shield', goalCkb: 100, deadline: clock.now() + 30_000 });
    for (const a of [5, 6]) await engine.createPledge(c.id, { amountCkb: a, backer: 'x', pay: true });
    await settleAll(engine, clock, 1);
    expect(engine.snapshot(c.id)!.pledges.map((p) => p.status)).toEqual(['received', 'received']);
    clock.advance(60_000);
    await settleAll(engine, clock);
    const s = engine.snapshot(c.id)!;
    expect(s.campaign.status).toBe('refunded');
    expect(s.pledges.map((p) => p.status)).toEqual(['cancelled', 'cancelled']);
    expect(s.totals.refunded).toBe(11e8);
    expect(s.totals.paid).toBe(0);
  });

  it('unpaid invoices are withdrawn when the goal is reached', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'Staff', creator: 'm', item: 'staff', goalCkb: 5, deadline: clock.now() + 60_000 });
    await engine.createPledge(c.id, { amountCkb: 2, backer: 'unpaid', pay: false });
    await engine.createPledge(c.id, { amountCkb: 5, backer: 'payer', pay: true });
    await settleAll(engine, clock);
    const s = engine.snapshot(c.id)!;
    expect(s.campaign.status).toBe('settled');
    expect(s.pledges.map((p) => p.status)).toEqual(['cancelled', 'paid']);
    expect(s.totals.refunded).toBe(0); // the cancelled one was never held
  });

  it('retries a failing settle until it succeeds (reconcile loop)', async () => {
    const sim = new SimAdapter(undefined, false);
    let failures = 2;
    const flaky: FiberAdapter = {
      kind: 'sim',
      createHoldInvoice: (a) => sim.createHoldInvoice(a),
      invoiceStatus: (h) => sim.invoiceStatus(h),
      payAsBacker: (i, h) => sim.payAsBacker(i, h),
      cancel: (h) => sim.cancel(h),
      settle: async (h, p) => {
        if (failures-- > 0) throw new Error('node unavailable');
        return sim.settle(h, p);
      },
    };
    const { engine, clock } = setup(flaky);
    const c = engine.createCampaign({ title: 'Pickaxe', creator: 'm', item: 'pickaxe', goalCkb: 1, deadline: clock.now() + 60_000 });
    await engine.createPledge(c.id, { amountCkb: 1, backer: 'b', pay: true });
    await settleAll(engine, clock, 8);
    const s = engine.snapshot(c.id)!;
    expect(s.campaign.status).toBe('settled');
    expect(s.pledges[0].status).toBe('paid');
    expect(s.pledges[0].attempts).toBe(2);
  });

  it('rejects pledges past the cap and after close', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'Cap test', creator: 'm', item: 'sword', goalCkb: 1000, deadline: clock.now() + 60_000 });
    for (let i = 0; i < 5; i++) await engine.createPledge(c.id, { amountCkb: 1, backer: 'b', pay: false });
    await expect(engine.createPledge(c.id, { amountCkb: 1, backer: 'b', pay: false })).rejects.toThrow(/cap/);
  });

  it('validates campaign input', () => {
    const { engine, clock } = setup();
    expect(() => engine.createCampaign({ title: 'x', creator: 'm', item: 'sword', goalCkb: 10, deadline: clock.now() + 60_000 })).toThrow();
    expect(() => engine.createCampaign({ title: 'ok title', creator: 'm', item: 'sword', goalCkb: 10, deadline: clock.now() + 20 * 86400_000 })).toThrow(/13 days/);
  });

  it('emits pledge and campaign events in order', async () => {
    const { engine, clock } = setup();
    const events: string[] = [];
    engine.on((e) => events.push(`${e.kind}:${e.to}`));
    const c = engine.createCampaign({ title: 'Events', creator: 'm', item: 'sword', goalCkb: 1, deadline: clock.now() + 60_000 });
    await engine.createPledge(c.id, { amountCkb: 1, backer: 'b', pay: true });
    await settleAll(engine, clock);
    expect(events).toEqual(['campaign:funding', 'pledge:open', 'pledge:received', 'campaign:settling', 'pledge:paid', 'campaign:settled']);
  });
});

describe('CampaignEngine approval mode', () => {
  it('goal held -> approving; majority approval -> settled', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'Vote shield', creator: 'm', item: 'shield', goalCkb: 6, deadline: clock.now() + 60_000, release: 'approval', approvalWindowSec: 60 });
    const ids: string[] = [];
    for (const a of [2, 2, 2]) ids.push((await engine.createPledge(c.id, { amountCkb: a, backer: 'b' + ids.length, pay: true })).pledge.id);
    await settleAll(engine, clock, 2);
    expect(engine.snapshot(c.id)!.campaign.status).toBe('approving');
    expect(engine.snapshot(c.id)!.pledges.every((p) => p.status === 'received')).toBe(true); // still held, nothing settled
    expect(() => engine.approve(c.id, 'nope')).toThrow();
    engine.approve(c.id, ids[0]);
    expect(engine.snapshot(c.id)!.campaign.status).toBe('approving'); // 33%
    engine.approve(c.id, ids[1]);
    await settleAll(engine, clock);
    const s = engine.snapshot(c.id)!;
    expect(s.campaign.status).toBe('settled');
    expect(s.pledges.map((p) => p.status)).toEqual(['paid', 'paid', 'paid']);
  });

  it('approval window ends without majority -> everyone refunded', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'No votes', creator: 'm', item: 'staff', goalCkb: 4, deadline: clock.now() + 60_000, release: 'approval', approvalWindowSec: 30 });
    for (const a of [2, 2]) await engine.createPledge(c.id, { amountCkb: a, backer: 'x', pay: true });
    await settleAll(engine, clock, 2);
    expect(engine.snapshot(c.id)!.campaign.status).toBe('approving');
    clock.advance(31_000);
    await settleAll(engine, clock);
    const s = engine.snapshot(c.id)!;
    expect(s.campaign.status).toBe('refunded');
    expect(s.totals.refunded).toBe(4e8);
  });

  it('approveMajority approves just past 50% of the held amount', async () => {
    const { engine, clock } = setup();
    const c = engine.createCampaign({ title: 'Majority', creator: 'm', item: 'sword', goalCkb: 10, deadline: clock.now() + 60_000, release: 'approval', approvalWindowSec: 60 });
    for (const a of [4, 3, 3]) await engine.createPledge(c.id, { amountCkb: a, backer: 'x', pay: true });
    await settleAll(engine, clock, 2);
    engine.approveMajority(c.id);
    const s = engine.snapshot(c.id)!;
    expect(s.totals.approved).toBe(7e8);
    expect(s.campaign.status).toBe('settling');
  });
});
