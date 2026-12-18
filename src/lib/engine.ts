// Campaign engine: the one place that talks to Fiber and drives the state machine.
// Runs server-side in live mode (SQLite + real fnn) and in the browser in demo mode
// (memory + SimAdapter). Same code path either way.
import type { FiberAdapter } from './fiber/adapter';
import { newSecret } from './fiber/adapter';
import { applyInvoiceStatus, canAcceptPledge, decideCampaign, isFinal, isLive, OPEN_TTL_MS, pledgeIntent, totals } from './machine';
import type { Store } from './store/store';
import {
  ITEM_TYPES, MAX_HELD_PLEDGES_PER_CAMPAIGN, SHANNONS_PER_CKB,
  type Campaign, type CampaignSnapshot, type ItemType, type Mode, type Pledge, type PublicPledge,
} from './types';

export interface EngineEvent {
  campaignId: string;
  kind: 'campaign' | 'pledge';
  pledgeId?: string;
  from?: string;
  to?: string;
}

export interface CreateCampaignInput {
  title: string;
  creator: string;
  blurb?: string;
  item: ItemType;
  goalCkb: number;
  deadline: number;
  id?: string;
  release?: 'auto' | 'approval';
  approvalWindowSec?: number;
}

const HOUR = 3600_000;
export const MAX_DEADLINE_MS = 13 * 24 * HOUR; // hold TLCs max out at 14 days (final_expiry_delta)
export const MIN_DEADLINE_MS = 20_000;

export function rid(prefix = ''): string {
  const b = new Uint8Array(6);
  globalThis.crypto.getRandomValues(b);
  return prefix + Array.from(b, (x) => (x % 36).toString(36)).join('');
}

export const publicPledge = ({ preimage: _p, ...rest }: Pledge): PublicPledge => rest;

export class CampaignEngine {
  private listeners = new Set<(e: EngineEvent) => void>();
  private ticking = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastAttempt = new Map<string, number>();

  constructor(
    readonly store: Store,
    readonly fiber: FiberAdapter,
    readonly mode: Mode,
    private now: () => number = () => Date.now(),
    readonly cap = MAX_HELD_PLEDGES_PER_CAMPAIGN,
  ) {}

  on(fn: (e: EngineEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(e: EngineEvent) {
    for (const fn of this.listeners) {
      try { fn(e); } catch { /* listener errors never break the engine */ }
    }
  }

  createCampaign(input: CreateCampaignInput): Campaign {
    const now = this.now();
    const title = input.title?.trim();
    if (!title || title.length < 3 || title.length > 80) throw new Error('title must be 3-80 characters');
    if (!ITEM_TYPES.includes(input.item)) throw new Error('unknown item type');
    if (!(input.goalCkb >= 1 && input.goalCkb <= 100_000)) throw new Error('goal must be 1-100000 CKB');
    const span = input.deadline - now;
    if (!(span >= MIN_DEADLINE_MS && span <= MAX_DEADLINE_MS)) throw new Error('deadline must be between 20 seconds and 13 days from now');
    const release = input.release === 'approval' ? 'approval' : 'auto';
    const windowSec = input.approvalWindowSec ?? 120;
    if (release === 'approval' && !(windowSec >= 20 && windowSec <= 6 * 3600)) throw new Error('approval window must be 20 seconds to 6 hours');
    const c: Campaign = {
      id: input.id ?? rid('c'),
      release,
      approvalWindowMs: release === 'approval' ? windowSec * 1000 : undefined,
      title,
      creator: input.creator?.trim() || 'anonymous',
      blurb: input.blurb?.trim() ?? '',
      item: input.item,
      goal: Math.round(input.goalCkb * SHANNONS_PER_CKB),
      deadline: input.deadline,
      createdAt: now,
      status: 'funding',
    };
    this.store.putCampaign(c);
    this.emit({ campaignId: c.id, kind: 'campaign', to: 'funding' });
    return c;
  }

  /** One pledge = one HOLD invoice on the creator node. With pay=true the backer wallet pays it. */
  async createPledge(campaignId: string, args: { amountCkb: number; backer: string; pay: boolean }): Promise<{ pledge: PublicPledge }> {
    const c = this.store.getCampaign(campaignId);
    if (!c) throw new Error('campaign not found');
    const now = this.now();
    const ok = canAcceptPledge(c, this.store.listPledges(campaignId), now, this.cap);
    if (!ok.ok) throw new Error(ok.reason);
    if (!(args.amountCkb >= 0.1 && args.amountCkb <= 10_000)) throw new Error('amount must be 0.1-10000 CKB');
    const amount = Math.round(args.amountCkb * SHANNONS_PER_CKB);
    const { preimage, paymentHash } = await newSecret();
    const remaining = c.deadline - now;
    const { invoice } = await this.fiber.createHoldInvoice({
      amount,
      paymentHash,
      description: `Modpool pledge: ${c.title}`.slice(0, 120),
      expirySec: Math.ceil(Math.min(remaining, OPEN_TTL_MS) / 1000) + 60,
      // Held funds must outlive the deadline plus any approval window.
      finalExpiryDeltaMs: Math.min(14 * 24 * HOUR, Math.max(16 * HOUR, remaining + (c.approvalWindowMs ?? 0) + 2 * HOUR)),
    });
    const p: Pledge = {
      id: rid('p'), campaignId, backer: args.backer?.trim().slice(0, 32) || 'anon', amount, paymentHash, preimage, invoice,
      status: 'open', intent: 'none', attempts: 0, createdAt: now, updatedAt: now,
    };
    this.store.putPledge(p);
    this.emit({ campaignId, kind: 'pledge', pledgeId: p.id, to: 'open' });
    if (args.pay) {
      try {
        await this.fiber.payAsBacker(invoice, paymentHash);
      } catch (e) {
        p.lastError = `pay: ${(e as Error).message}`;
        p.updatedAt = this.now();
        this.store.putPledge(p);
        throw new Error(`invoice created but backer payment failed: ${(e as Error).message}`);
      }
    }
    return { pledge: publicPledge(p) };
  }

  /** Approval mode: a backer approves releasing their held pledge to the creator. */
  approve(campaignId: string, pledgeId: string) {
    const c = this.store.getCampaign(campaignId);
    if (!c) throw new Error('campaign not found');
    if (c.status !== 'approving') throw new Error(`campaign is ${c.status}, not awaiting approval`);
    const p = this.store.getPledge(pledgeId);
    if (!p || p.campaignId !== campaignId) throw new Error('pledge not found');
    if (p.status !== 'received') throw new Error(`pledge is ${p.status}`);
    if (p.approved) return;
    p.approved = true;
    p.updatedAt = this.now();
    this.store.putPledge(p);
    this.emit({ campaignId, kind: 'pledge', pledgeId, to: 'approved' });
    this.advance(campaignId);
  }

  /** Demo control: approve held pledges (oldest first) until a majority of the held amount has approved. */
  approveMajority(campaignId: string) {
    const ps = this.store.listPledges(campaignId).filter((p) => p.status === 'received');
    const held = ps.reduce((s, p) => s + p.amount, 0);
    let ok = ps.filter((p) => p.approved).reduce((s, p) => s + p.amount, 0);
    for (const p of ps) {
      if (ok * 2 > held) break;
      if (!p.approved) { this.approve(campaignId, p.id); ok += p.amount; }
    }
  }

  /** Demo control: move a funding campaign's deadline to now. The normal refund path then runs. */
  expireNow(campaignId: string) {
    const c = this.store.getCampaign(campaignId);
    if (!c) throw new Error('campaign not found');
    if (c.status === 'approving') { c.approveBy = this.now(); this.store.putCampaign(c); this.emit({ campaignId, kind: 'campaign', to: 'approving' }); return; }
    if (c.status !== 'funding') throw new Error(`campaign is ${c.status}`);
    c.deadline = this.now();
    this.store.putCampaign(c);
    this.emit({ campaignId, kind: 'campaign', to: 'funding' });
  }

  snapshot(campaignId: string): CampaignSnapshot | undefined {
    const campaign = this.store.getCampaign(campaignId);
    if (!campaign) return undefined;
    const pledges = this.store.listPledges(campaignId);
    return { campaign, pledges: pledges.map(publicPledge), totals: totals(pledges), mode: this.mode, serverTime: this.now() };
  }

  list(): CampaignSnapshot[] {
    return this.store.listCampaigns().map((c) => this.snapshot(c.id)!);
  }

  start(intervalMs = 300) {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), intervalMs);
  }
  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Reconcile loop: observe real invoice states, advance campaigns, retry settle/cancel until final. */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      for (const id of this.store.activeCampaignIds()) {
        try { await this.reconcile(id); } catch { /* keep going; retried next tick */ }
      }
    } finally {
      this.ticking = false;
    }
  }

  async reconcile(campaignId: string): Promise<void> {
    await this.observe(campaignId);
    this.advance(campaignId);
    const acted = await this.act(campaignId);
    if (acted) {
      await this.observe(campaignId);
      this.advance(campaignId);
    }
  }

  private async observe(campaignId: string) {
    const live = this.store.listPledges(campaignId).filter((p) => isLive(p.status));
    await Promise.all(live.map(async (p) => {
      let observed;
      try { observed = await this.fiber.invoiceStatus(p.paymentHash); } catch { return; }
      const next = applyInvoiceStatus(p.status, observed);
      if (next === p.status) return;
      const from = p.status;
      const now = this.now();
      const fresh = this.store.getPledge(p.id)!;
      fresh.status = next;
      fresh.updatedAt = now;
      if (next === 'received' || (next === 'paid' && !fresh.receivedAt)) fresh.receivedAt = now;
      if (isFinal(next)) { fresh.finalAt = now; fresh.intent = 'none'; }
      this.store.putPledge(fresh);
      this.emit({ campaignId, kind: 'pledge', pledgeId: p.id, from, to: next });
    }));
  }

  private advance(campaignId: string) {
    const c = this.store.getCampaign(campaignId)!;
    const now = this.now();
    const next = decideCampaign(c, this.store.listPledges(campaignId), now);
    if (next === c.status) return;
    const from = c.status;
    c.status = next;
    if (next === 'settling' && !c.goalReachedAt) c.goalReachedAt = now;
    if (next === 'approving') { c.goalReachedAt = now; c.approveBy = now + (c.approvalWindowMs ?? 120_000); }
    if (next === 'settled' || next === 'refunded') c.closedAt = now;
    this.store.putCampaign(c);
    this.emit({ campaignId, kind: 'campaign', from, to: next });
  }

  private async act(campaignId: string): Promise<boolean> {
    const c = this.store.getCampaign(campaignId)!;
    const now = this.now();
    const jobs: Promise<void>[] = [];
    for (const p of this.store.listPledges(campaignId)) {
      const intent = pledgeIntent(c.status, p, now);
      if (intent !== p.intent) { p.intent = intent; this.store.putPledge(p); }
      if (intent === 'none') continue;
      // First attempt is immediate; a sent settle/cancel gets 1.5 s to show up in the
      // invoice status before we retry, then exponential backoff on errors.
      const backoff = Math.max(1500, Math.min(250 * 2 ** Math.min(p.attempts, 5), 8000));
      const last = this.lastAttempt.get(p.id);
      if (last !== undefined && now - last < backoff) continue;
      this.lastAttempt.set(p.id, now);
      jobs.push((async () => {
        try {
          if (intent === 'settle') await this.fiber.settle(p.paymentHash, p.preimage);
          else await this.fiber.cancel(p.paymentHash);
          const fresh = this.store.getPledge(p.id)!;
          fresh.lastError = undefined;
          this.store.putPledge(fresh);
        } catch (e) {
          const fresh = this.store.getPledge(p.id)!;
          fresh.attempts += 1;
          fresh.lastError = `${intent}: ${(e as Error).message}`.slice(0, 200);
          fresh.updatedAt = this.now();
          this.store.putPledge(fresh);
        }
      })());
    }
    await Promise.all(jobs);
    return jobs.length > 0;
  }
}
