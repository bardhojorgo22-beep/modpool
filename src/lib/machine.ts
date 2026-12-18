// Pure state machine for pledges and campaigns. No I/O: the engine feeds it
// real invoice statuses (live) or simulated ones (demo) and acts on the result.
import type {
  Campaign,
  CampaignStatus,
  CampaignTotals,
  FiberInvoiceStatus,
  Pledge,
  PledgeIntent,
  PledgeStatus,
} from './types';

export const FINAL_PLEDGE: ReadonlySet<PledgeStatus> = new Set(['paid', 'cancelled', 'expired']);
export const isFinal = (s: PledgeStatus) => FINAL_PLEDGE.has(s);
export const isLive = (s: PledgeStatus) => !isFinal(s); // open or received

const FROM_FIBER: Record<FiberInvoiceStatus, PledgeStatus> = {
  Open: 'open',
  Received: 'received',
  Paid: 'paid',
  Cancelled: 'cancelled',
  Expired: 'expired',
};

/** Allowed pledge transitions. Final states are sticky; a held pledge never goes back to open. */
const ALLOWED: Record<PledgeStatus, PledgeStatus[]> = {
  open: ['received', 'cancelled', 'expired', 'paid'],
  received: ['paid', 'cancelled'],
  paid: [],
  cancelled: [],
  expired: [],
};

export function canTransition(from: PledgeStatus, to: PledgeStatus): boolean {
  return from === to || ALLOWED[from].includes(to);
}

/**
 * Map an observed Fiber invoice status onto a pledge. Returns the new status, or the
 * current one if the observation is stale or illegal (e.g. node briefly reports
 * Received after we saw Paid).
 */
export function applyInvoiceStatus(current: PledgeStatus, observed: FiberInvoiceStatus): PledgeStatus {
  const next = FROM_FIBER[observed];
  if (!next) return current;
  return canTransition(current, next) ? next : current;
}

export function totals(pledges: (Pick<Pledge, 'status' | 'amount' | 'receivedAt' | 'backer'> & { approved?: boolean })[]): CampaignTotals {
  const counts: Record<PledgeStatus, number> = { open: 0, received: 0, paid: 0, cancelled: 0, expired: 0 };
  let held = 0, paid = 0, refunded = 0, pending = 0, approved = 0;
  const backers = new Set<string>();
  for (const p of pledges) {
    counts[p.status]++;
    if (p.status === 'received' || p.status === 'paid') { held += p.amount; backers.add(p.backer); }
    if (p.status === 'paid') paid += p.amount;
    if (p.status === 'cancelled' && p.receivedAt) refunded += p.amount;
    if (p.status === 'open') pending += p.amount;
    if (p.approved && (p.status === 'received' || p.status === 'paid')) approved += p.amount;
  }
  return { held, paid, refunded, pending, approved, backers: backers.size, counts };
}

/**
 * Campaign decision. All-or-nothing:
 *  - funding  -> settling   as soon as held funds reach the goal (before the deadline)
 *  - funding  -> approving  instead, in approval mode; approving -> settling on a majority
 *    of the held amount, or -> refunding when the approval window ends
 *  - funding  -> refunding  when the deadline passes under goal
 *  - settling -> settled    when no pledge is still open/received
 *  - refunding-> refunded   when no pledge is still open/received
 */
export function decideCampaign(
  c: Pick<Campaign, 'status' | 'goal' | 'deadline'> & Partial<Pick<Campaign, 'release' | 'approveBy'>>,
  pledges: (Pick<Pledge, 'status' | 'amount' | 'receivedAt' | 'backer'> & { approved?: boolean })[],
  now: number,
): CampaignStatus {
  const t = totals(pledges);
  const anyLive = pledges.some((p) => isLive(p.status));
  switch (c.status) {
    case 'funding':
      if (t.held >= c.goal) return c.release === 'approval' ? 'approving' : 'settling';
      if (now >= c.deadline) return 'refunding';
      return 'funding';
    case 'approving':
      // Strict majority of the held amount must approve; otherwise everyone is refunded at the window's end.
      if (t.held > 0 && t.approved * 2 > t.held) return 'settling';
      if (c.approveBy !== undefined && now >= c.approveBy) return 'refunding';
      return 'approving';
    case 'settling':
      return anyLive ? 'settling' : 'settled';
    case 'refunding':
      return anyLive ? 'refunding' : 'refunded';
    default:
      return c.status;
  }
}

/** Unpaid invoices are withdrawn after this long so they can't be paid into a dead slot. */
export const OPEN_TTL_MS = 5 * 60 * 1000;

/**
 * What to do with one pledge given its campaign's status.
 * Settling/settled campaigns settle held pledges (late ones too) and withdraw unpaid invoices;
 * refunding/refunded campaigns cancel everything still live.
 */
export function pledgeIntent(campaign: CampaignStatus, p: Pick<Pledge, 'status' | 'createdAt'>, now: number): PledgeIntent {
  if (isFinal(p.status)) return 'none';
  switch (campaign) {
    case 'settling':
    case 'settled':
      return p.status === 'received' ? 'settle' : 'cancel';
    case 'refunding':
    case 'refunded':
      return 'cancel';
    case 'approving':
      return p.status === 'open' ? 'cancel' : 'none'; // held funds stay locked while backers vote
    case 'funding':
      return p.status === 'open' && now - p.createdAt > OPEN_TTL_MS ? 'cancel' : 'none';
  }
}

export function canAcceptPledge(c: Pick<Campaign, 'status' | 'deadline'>, pledges: Pick<Pledge, 'status'>[], now: number, cap: number): { ok: true } | { ok: false; reason: string } {
  if (c.status !== 'funding') return { ok: false, reason: `campaign is ${c.status}` };
  if (now >= c.deadline) return { ok: false, reason: 'deadline passed' };
  const live = pledges.filter((p) => isLive(p.status)).length;
  if (live >= cap) return { ok: false, reason: `held pledge cap reached (${cap} per channel)` };
  return { ok: true };
}
