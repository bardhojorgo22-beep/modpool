'use client';
// Home-page hero preview: a separate, always-SIMULATED engine that loops
// fill -> settle -> showcase -> next item. Labelled "Preview · simulated" in the UI.
// It never touches the real campaign list or the live nodes.
import { useEffect, useState } from 'react';
import { CampaignEngine } from '@/lib/engine';
import { SimAdapter } from '@/lib/fiber/sim';
import { randomBacker } from '@/lib/seed';
import { MemoryStore } from '@/lib/store/store';
import { ITEM_TYPES, type CampaignSnapshot } from '@/lib/types';

const TITLES: Record<string, string> = {
  sword: 'ARC-9 Blade Pack', shield: 'Bastion MK-II', staff: 'Conduit Staff', pickaxe: 'Deepcore Pickaxe',
};

export function useAttractLoop(enabled = true) {
  const [snap, setSnap] = useState<CampaignSnapshot>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const engine = new CampaignEngine(new MemoryStore(), new SimAdapter(), 'demo');
    engine.start(150);
    let current = '';
    const off = engine.on((e) => { if (e.campaignId === current) setSnap(engine.snapshot(current)); });
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    (async () => {
      for (let round = 0; alive; round++) {
        const item = ITEM_TYPES[round % ITEM_TYPES.length];
        const c = engine.createCampaign({ title: TITLES[item], creator: 'preview', item, goalCkb: 40, deadline: Date.now() + 3600_000 });
        // Start part-way so the first seconds already show an assembly in progress.
        const start = round === 0 ? [6, 5, 6, 5, 6] : [];
        for (const a of start) await engine.createPledge(c.id, { amountCkb: a, backer: randomBacker(), pay: true });
        await sleep(170);
        await engine.tick();
        current = c.id;
        setSnap(engine.snapshot(c.id));
        await sleep(round === 0 ? 900 : 1600);
        while (alive) {
          const s = engine.snapshot(c.id)!;
          if (s.campaign.status !== 'funding') break;
          const left = (s.campaign.goal - s.totals.held) / 1e8;
          const a = Math.max(1, Math.min(left, Math.round((2 + Math.random() * 4) * 10) / 10));
          try { await engine.createPledge(c.id, { amountCkb: a, backer: randomBacker(), pay: true }); } catch { break; }
          await sleep(round === 0 ? 480 : 700);
        }
        await sleep(7500);
      }
    })();
    return () => { alive = false; off(); engine.stop(); };
  }, [enabled]);
  return snap;
}
