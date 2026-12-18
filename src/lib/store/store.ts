import type { Campaign, Pledge } from '../types';

/** Synchronous persistence. MemoryStore (demo, tests) and SqliteStore (live). */
export interface Store {
  listCampaigns(): Campaign[];
  getCampaign(id: string): Campaign | undefined;
  putCampaign(c: Campaign): void;
  listPledges(campaignId: string): Pledge[];
  getPledge(id: string): Pledge | undefined;
  putPledge(p: Pledge): void;
  /** Campaigns that still have work: not final, or any pledge still open/received. */
  activeCampaignIds(): string[];
}

export class MemoryStore implements Store {
  private campaigns = new Map<string, Campaign>();
  private pledges = new Map<string, Pledge>();

  listCampaigns() {
    return [...this.campaigns.values()].sort((a, b) => b.createdAt - a.createdAt).map((c) => ({ ...c }));
  }
  getCampaign(id: string) {
    const c = this.campaigns.get(id);
    return c && { ...c };
  }
  putCampaign(c: Campaign) {
    this.campaigns.set(c.id, { ...c });
  }
  listPledges(campaignId: string) {
    return [...this.pledges.values()].filter((p) => p.campaignId === campaignId).sort((a, b) => a.createdAt - b.createdAt).map((p) => ({ ...p }));
  }
  getPledge(id: string) {
    const p = this.pledges.get(id);
    return p && { ...p };
  }
  putPledge(p: Pledge) {
    this.pledges.set(p.id, { ...p });
  }
  activeCampaignIds() {
    const live = new Set([...this.pledges.values()].filter((p) => p.status === 'open' || p.status === 'received').map((p) => p.campaignId));
    return [...this.campaigns.values()].filter((c) => c.status === 'funding' || c.status === 'approving' || c.status === 'settling' || c.status === 'refunding' || live.has(c.id)).map((c) => c.id);
  }
}
