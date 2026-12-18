// Live-mode singleton: SQLite + real fnn nodes + the reconcile loop. Server only.
import { CampaignEngine } from '@/lib/engine';
import { FnnAdapter } from '@/lib/fiber/fnn';
import { fireAmounts, randomBacker, SEED } from '@/lib/seed';
import { SqliteStore } from '@/lib/store/sqlite';
import { SHANNONS_PER_CKB } from '@/lib/types';

interface Runtime { engine: CampaignEngine; fnn: FnnAdapter; firing: Set<string> }
const g = globalThis as unknown as { __modpool?: Runtime };

export function runtime(): Runtime {
  if (g.__modpool) return g.__modpool;
  const fnn = new FnnAdapter(process.env.FNN_CREATOR_RPC || 'http://127.0.0.1:8247', process.env.FNN_BACKER_RPC || 'http://127.0.0.1:8237');
  const store = new SqliteStore(process.env.MODPOOL_DB || './data/modpool.db');
  const engine = new CampaignEngine(store, fnn, 'live');
  if (store.listCampaigns().length === 0) {
    // Live seed: campaigns only. Every pledge in live mode is a real hold invoice.
    for (const s of SEED) {
      engine.createCampaign({ id: s.id, title: s.title, creator: s.creator, blurb: s.blurb, item: s.item, goalCkb: Math.min(s.goalCkb, 40), deadline: Date.now() + s.deadlineIn, release: s.release, approvalWindowSec: s.approvalWindowSec });
    }
  }
  engine.start(250);
  g.__modpool = { engine, fnn, firing: new Set() };
  return g.__modpool;
}

/** Demo control for the video: fire N REAL pledges from backer node B, staggered so each lands visibly. */
export async function fireLive(campaignId: string, count: number, toGoal: boolean) {
  const { engine, firing } = runtime();
  if (firing.has(campaignId)) throw new Error('already firing');
  const snap = engine.snapshot(campaignId);
  if (!snap) throw new Error('campaign not found');
  const remaining = (snap.campaign.goal - snap.totals.held) / SHANNONS_PER_CKB;
  const amounts = fireAmounts(count, remaining, toGoal);
  firing.add(campaignId);
  void (async () => {
    try {
      for (const a of amounts) {
        try { await engine.createPledge(campaignId, { amountCkb: a, backer: randomBacker(), pay: true }); } catch { break; }
        await new Promise((r) => setTimeout(r, 550 + Math.random() * 350));
      }
    } finally {
      firing.delete(campaignId);
    }
  })();
  return amounts.length;
}
