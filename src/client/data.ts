'use client';
// One data interface for the UI. LIVE: server API + SSE (real fnn nodes).
// DEMO: the same CampaignEngine runs in this browser tab with a SIMULATED Fiber adapter.
import { useEffect, useState } from 'react';
import { CampaignEngine, type CreateCampaignInput, type EngineEvent } from '@/lib/engine';
import { SimAdapter } from '@/lib/fiber/sim';
import { MODE } from '@/lib/mode';
import { fireAmounts, randomBacker, SEED } from '@/lib/seed';
import { MemoryStore } from '@/lib/store/store';
import { SHANNONS_PER_CKB, type Campaign, type CampaignSnapshot } from '@/lib/types';

export interface NodeStatus {
  mode: 'live' | 'demo';
  ok?: boolean;
  error?: string;
  version?: string;
  creatorPubkey?: string;
  backerPubkey?: string;
  channel?: { id: string; outpoint: string; backerLocal: number; creatorSide: number; heldTlc: number } | null;
}

export interface DataSource {
  list(): Promise<CampaignSnapshot[]>;
  subscribe(id: string, cb: (s: CampaignSnapshot, e?: EngineEvent) => void): () => void;
  pledge(id: string, amountCkb: number, backer: string): Promise<void>;
  fire(id: string, count: number, toGoal: boolean): Promise<number>;
  create(input: Omit<CreateCampaignInput, 'id'>): Promise<Campaign>;
  expire(id: string): Promise<void>;
  approve(id: string, pledgeId: string): Promise<void>;
  approveMajority(id: string): Promise<void>;
  status(): Promise<NodeStatus>;
}

// ---------- demo ----------
let demo: { engine: CampaignEngine; ready: Promise<void> } | undefined;
const firing = new Set<string>();

function demoEngine() {
  if (demo) return demo;
  const engine = new CampaignEngine(new MemoryStore(), new SimAdapter(), 'demo');
  const ready = (async () => {
    const base = Date.now() - 3 * 3600_000;
    for (const [i, s] of SEED.entries()) {
      engine.createCampaign({ id: s.id, title: s.title, creator: s.creator, blurb: s.blurb, item: s.item, goalCkb: s.goalCkb, deadline: Date.now() + s.deadlineIn, release: s.release, approvalWindowSec: s.approvalWindowSec });
      const c = engine.store.getCampaign(s.id)!;
      engine.store.putCampaign({ ...c, createdAt: base + i * 1000 });
      for (const a of s.demoPledges) await engine.createPledge(s.id, { amountCkb: a, backer: randomBacker(), pay: true });
    }
    // Let the simulated holds land before the UI's first snapshot, so they appear already docked.
    await new Promise((r) => setTimeout(r, 320));
    await engine.tick();
    engine.start(200);
  })();
  demo = { engine, ready };
  return demo;
}

const demoSource: DataSource = {
  async list() { const d = demoEngine(); await d.ready; return d.engine.list(); },
  subscribe(id, cb) {
    const d = demoEngine();
    let off: (() => void) | undefined;
    let alive = true;
    d.ready.then(() => {
      if (!alive) return;
      const s = d.engine.snapshot(id);
      if (s) cb(s);
      off = d.engine.on((e) => { if (e.campaignId === id) { const s2 = d.engine.snapshot(id); if (s2) cb(s2, e); } });
    });
    return () => { alive = false; off?.(); };
  },
  async pledge(id, amountCkb, backer) { const d = demoEngine(); await d.ready; await d.engine.createPledge(id, { amountCkb, backer, pay: true }); },
  async fire(id, count, toGoal) {
    const d = demoEngine(); await d.ready;
    if (firing.has(id)) return 0;
    const s = d.engine.snapshot(id)!;
    const amounts = fireAmounts(count, (s.campaign.goal - s.totals.held) / SHANNONS_PER_CKB, toGoal);
    firing.add(id);
    void (async () => {
      try {
        for (const a of amounts) {
          try { await d.engine.createPledge(id, { amountCkb: a, backer: randomBacker(), pay: true }); } catch { break; }
          await new Promise((r) => setTimeout(r, 550 + Math.random() * 350));
        }
      } finally { firing.delete(id); }
    })();
    return amounts.length;
  },
  async create(input) { const d = demoEngine(); await d.ready; return d.engine.createCampaign(input); },
  async status() { return { mode: 'demo' }; },
  async expire(id) { const d = demoEngine(); await d.ready; d.engine.expireNow(id); },
  async approve(id, pledgeId) { const d = demoEngine(); await d.ready; d.engine.approve(id, pledgeId); },
  async approveMajority(id) { const d = demoEngine(); await d.ready; d.engine.approveMajority(id); },
};

// ---------- live ----------
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { 'content-type': 'application/json' }, cache: 'no-store' });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || r.statusText);
  return body;
}

const liveSource: DataSource = {
  list: () => api('/api/campaigns'),
  subscribe(id, cb) {
    const es = new EventSource(`/api/campaigns/${id}/events`);
    es.addEventListener('snapshot', (m) => { const d = JSON.parse((m as MessageEvent).data); cb(d.snapshot, d.event); });
    return () => es.close();
  },
  async pledge(id, amountCkb, backer) { await api(`/api/campaigns/${id}/pledges`, { method: 'POST', body: JSON.stringify({ amountCkb, backer, pay: true }) }); },
  async fire(id, count, toGoal) { return (await api<{ firing: number }>(`/api/campaigns/${id}/fire`, { method: 'POST', body: JSON.stringify({ count, toGoal }) })).firing; },
  create: (input) => api('/api/campaigns', { method: 'POST', body: JSON.stringify(input) }),
  status: () => api('/api/status'),
  async expire(id) { await api(`/api/campaigns/${id}/expire`, { method: 'POST', body: '{}' }); },
  async approve(id, pledgeId) { await api(`/api/campaigns/${id}/approve`, { method: 'POST', body: JSON.stringify({ pledgeId }) }); },
  async approveMajority(id) { await api(`/api/campaigns/${id}/approve`, { method: 'POST', body: JSON.stringify({ majority: true }) }); },
};

export const data: DataSource = MODE === 'live' ? liveSource : demoSource;

// ---------- hooks ----------
export function useCampaign(id: string) {
  const [snap, setSnap] = useState<CampaignSnapshot>();
  const [lastEvent, setLastEvent] = useState<EngineEvent>();
  useEffect(() => data.subscribe(id, (s, e) => { setSnap(s); if (e) setLastEvent(e); }), [id]);
  return { snap, lastEvent };
}

export function useCampaignList() {
  const [list, setList] = useState<CampaignSnapshot[]>();
  useEffect(() => {
    let alive = true;
    const load = () => data.list().then((l) => alive && setList(l)).catch(() => alive && setList([]));
    load();
    const t = setInterval(load, 2000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return list;
}

export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

export function useNodeStatus() {
  const [s, setS] = useState<NodeStatus>();
  useEffect(() => {
    let alive = true;
    const load = () => data.status().then((x) => alive && setS(x)).catch((e) => alive && setS({ mode: 'live', ok: false, error: String(e) }));
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return s;
}
