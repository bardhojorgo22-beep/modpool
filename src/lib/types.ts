// Domain types shared by server (live mode) and browser (demo mode).

export type ItemType = 'sword' | 'shield' | 'staff' | 'pickaxe';
export const ITEM_TYPES: ItemType[] = ['sword', 'shield', 'staff', 'pickaxe'];

/** Fiber's own invoice status names (fnn v0.10.1 `CkbInvoiceStatus`). */
export type FiberInvoiceStatus = 'Open' | 'Received' | 'Paid' | 'Cancelled' | 'Expired';

/**
 * Pledge lifecycle, mirrored 1:1 from the creator node's invoice status.
 *   open      invoice issued, not yet paid
 *   received  backer paid, funds are HELD in the channel (hold invoice, not spent)
 *   paid      creator revealed the preimage, funds settled to the creator
 *   cancelled hold released, backer refunded (or unpaid invoice withdrawn)
 *   expired   invoice expired unpaid
 */
export type PledgeStatus = 'open' | 'received' | 'paid' | 'cancelled' | 'expired';

/** What the engine wants to do next with a pledge's hold invoice. */
export type PledgeIntent = 'none' | 'settle' | 'cancel';

/**
 * Campaign lifecycle.
 *   funding    accepting pledges
 *   settling   goal reached: every held pledge is being settled
 *   settled    every pledge final, creator paid
 *   refunding  deadline passed under goal: every pledge is being cancelled
 *   refunded   every pledge final, backers refunded
 */
export type CampaignStatus = 'funding' | 'settling' | 'settled' | 'refunding' | 'refunded';

export interface Campaign {
  id: string;
  title: string;
  creator: string;
  blurb: string;
  item: ItemType;
  /** Goal in shannons (1 CKB = 1e8 shannons). */
  goal: number;
  /** Unix ms. */
  deadline: number;
  createdAt: number;
  status: CampaignStatus;
  goalReachedAt?: number;
  closedAt?: number;
}

export interface Pledge {
  id: string;
  campaignId: string;
  backer: string;
  amount: number; // shannons
  paymentHash: string;
  /** Secret K, sha256(K) = paymentHash. Server/engine only, never sent to clients. */
  preimage: string;
  invoice: string;
  status: PledgeStatus;
  intent: PledgeIntent;
  attempts: number;
  lastError?: string;
  createdAt: number;
  receivedAt?: number;
  finalAt?: number;
  updatedAt: number;
}

export type PublicPledge = Omit<Pledge, 'preimage'>;

export interface CampaignTotals {
  held: number; // received + paid
  paid: number;
  refunded: number; // cancelled after being received
  pending: number; // open
  backers: number;
  counts: Record<PledgeStatus, number>;
}

export interface CampaignSnapshot {
  campaign: Campaign;
  pledges: PublicPledge[];
  totals: CampaignTotals;
  mode: Mode;
  serverTime: number;
}

export type Mode = 'live' | 'demo';

export const SHANNONS_PER_CKB = 100_000_000;
export const MAX_HELD_PLEDGES_PER_CAMPAIGN = 100; // per channel; fnn caps in-flight TLCs at 125
