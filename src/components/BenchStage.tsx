'use client';
import { useEffect, useRef, useState } from 'react';
import type { Bench, BenchPhase } from '@/scene/bench';
import type { CampaignSnapshot } from '@/lib/types';
import { MODE } from '@/lib/mode';
import { ckb, ITEM_NAME } from './ui';

/** Mounts the three.js bench and feeds it every snapshot. The scene never runs on a timer of its own. */
export function BenchStage({ snap, hud = true, className = '', offsetX = 0 }: { snap?: CampaignSnapshot; hud?: boolean; className?: string; offsetX?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const bench = useRef<Bench | null>(null);
  const latest = useRef(snap);
  const [phase, setPhase] = useState<BenchPhase>('intro');
  const [failed, setFailed] = useState(false);
  latest.current = snap;

  useEffect(() => {
    let alive = true;
    let b: Bench | undefined;
    import('@/scene/bench').then(({ Bench }) => {
      if (!alive || !host.current) return;
      try {
        b = new Bench(host.current);
      } catch {
        setFailed(true);
        return;
      }
      b.onPhase = setPhase;
      if (offsetX) b.setFraming(offsetX);
      bench.current = b;
      (window as unknown as { __bench?: Bench }).__bench = b;
      if (latest.current) push(b, latest.current);
    });
    return () => { alive = false; b?.dispose(); bench.current = null; };
  }, []);

  useEffect(() => { if (bench.current && snap) push(bench.current, snap); }, [snap]);

  return (
    <div className={className}>
     <div className="relative h-full w-full overflow-hidden bg-ink">
      <div ref={host} className="absolute inset-0" />
      {failed && <div className="absolute inset-0 grid place-items-center text-sm text-muted">WebGL is unavailable in this browser.</div>}
      {hud && snap && <Hud snap={snap} phase={phase} />}
     </div>
    </div>
  );
}

function push(b: Bench, s: CampaignSnapshot) {
  b.sync({ id: s.campaign.id, item: s.campaign.item, goal: s.campaign.goal, status: s.campaign.status, pledges: s.pledges.map((p) => ({ id: p.id, status: p.status, amount: p.amount, backer: p.backer, approved: p.approved })) });
}

function useCountUp(target: number, rate = 6) {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    let raf = 0, last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      cur.current += (target - cur.current) * (1 - Math.exp(-rate * dt));
      if (Math.abs(target - cur.current) < target * 1e-4 + 1) cur.current = target;
      setV(cur.current);
      if (cur.current !== target) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, rate]);
  return v;
}

function ApprovalOverlay({ snap }: { snap: CampaignSnapshot }) {
  const { campaign: c, totals: t } = snap;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  const share = t.held ? t.approved / t.held : 0;
  const left = Math.max(0, (c.approveBy ?? now) - now);
  return (
    <div className="absolute left-5 top-[30%] flex w-[300px] flex-col items-start lg:left-7">
      <div className="rise font-display text-[13px] font-semibold uppercase tracking-[0.24em] text-[#cfe9ff]">Goal held · funds locked</div>
      <div className="rise mt-2 font-display text-[34px] font-bold uppercase leading-none tracking-[0.1em] text-fg lg:text-[40px]">Backers vote</div>
      <div className="rise mt-4 w-full rounded-xl border border-white/15 bg-black/50 p-3 backdrop-blur">
        <div className="flex justify-between font-mono text-[11px] text-muted"><span>approved</span><span className="tabular">{Math.round(share * 100)}% · need &gt;50%</span></div>
        <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#ffe2a6] to-gold transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
          <div className="absolute inset-y-[-2px] left-1/2 w-px bg-white/70" />
        </div>
        <div className="mt-2 font-mono text-[11px] text-dim tabular">{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')} left · no majority = everyone refunded</div>
      </div>
    </div>
  );
}

function Hud({ snap, phase }: { snap: CampaignSnapshot; phase: BenchPhase }) {
  const { campaign: c, totals: t } = snap;
  const held = useCountUp(t.held);
  const refunded = useCountUp(t.refunded);
  const pct = Math.min(999, Math.round((t.held / c.goal) * 100));
  const success = c.status === 'settling' || c.status === 'settled';
  const failing = c.status === 'refunding' || c.status === 'refunded';
  const wereHeld = snap.pledges.filter((p) => p.receivedAt).length;
  const released = snap.pledges.filter((p) => p.receivedAt && p.status === 'cancelled').length;
  const showStamp = success && (phase === 'showcase');
  const approving = c.status === 'approving';

  return (
    <div className="pointer-events-none absolute inset-0">
      {/* top bar */}
      <div className="absolute left-0 right-0 top-0 flex items-start justify-between p-5 lg:p-7">
        <div className="rise">
          <div className="eyebrow">{ITEM_NAME[c.item]} assembly bench</div>
          <div className="mt-1 max-w-[46ch] font-display text-[15px] font-medium text-fg/90">{c.title}</div>
        </div>
        <div className="flex flex-col items-end gap-2">
          {MODE === 'demo' ? (
            <span className="sim-stripes rounded-md border border-[#ffbe5c]/50 px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#ffcf85]">Simulated pledges</span>
          ) : (
            <span className="rounded-md border border-mint/35 bg-black/40 px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mint">Live · driven by real invoice states</span>
          )}
        </div>
      </div>

      {/* bottom-left numbers */}
      <div className="absolute bottom-0 left-0 p-5 lg:p-7 max-sm:m-3 max-sm:rounded-xl max-sm:border max-sm:border-white/[0.06] max-sm:bg-ink/75 max-sm:p-4 max-sm:backdrop-blur-md">
        <div className="eyebrow">{success ? 'Settled to creator' : failing ? 'Held, now returning' : 'Held in hold invoices'}</div>
        <div className="mt-1 flex items-baseline gap-2.5">
          <span className={`font-display text-[44px] font-semibold leading-none tabular lg:text-[56px] ${success ? 'text-gold' : failing ? 'text-refund/90' : 'text-fg'}`}>{ckb(held, 1)}</span>
          <span className="font-display text-lg text-muted tabular">/ {ckb(c.goal, 0)} CKB</span>
        </div>
        <div className="mt-2 flex items-center gap-3 font-mono text-[11.5px] text-muted">
          <span className={success ? 'text-gold' : 'text-cyan'}>{pct}%</span>
          <span className="h-3 w-px bg-white/15" />
          <span>{t.backers} backer{t.backers === 1 ? '' : 's'}</span>
          <span className="h-3 w-px bg-white/15" />
          <span>{t.counts.received} held · {t.counts.paid} settled</span>
        </div>
      </div>

      {/* settlement stamp */}
      {showStamp && (
        <div className="absolute left-5 top-[30%] flex flex-col items-start lg:left-7">
          <div className="stamp font-display text-[13px] font-semibold uppercase text-gold/90">Goal reached</div>
          <div className="stamp mt-2 origin-left font-display text-[46px] font-bold uppercase leading-none tracking-[0.18em] text-gold drop-shadow-[0_0_30px_rgba(255,217,138,0.45)] lg:text-[60px]">Funded</div>
          <div className="rise mt-3 max-w-[32ch] font-mono text-[11.5px] leading-relaxed text-gold/75" style={{ animationDelay: '.5s' }}>
            {t.counts.paid} hold invoice{t.counts.paid === 1 ? '' : 's'} settled on Fiber · creator paid {ckb(t.paid)} CKB
          </div>
        </div>
      )}

      {/* approval vote */}
      {approving && <ApprovalOverlay snap={snap} />}

      {/* refund ticker */}
      {failing && (
        <div className="absolute left-5 top-[30%] flex flex-col items-start lg:left-7">
          <div className="rise font-display text-[13px] font-semibold uppercase tracking-[0.24em] text-refund/90">Deadline missed</div>
          <div className="rise mt-2 font-display text-[36px] font-bold uppercase leading-none tracking-[0.12em] text-fg/90 lg:text-[46px]">{c.status === 'refunded' ? 'Everyone refunded' : 'Refunding'}</div>
          <div className="rise mt-4 flex items-center gap-4 rounded-full border border-refund/30 bg-black/50 px-4 py-2 font-mono text-[12px] text-refund backdrop-blur">
            <span className="tabular">{released}/{wereHeld} holds released</span>
            <span className="h-3 w-px bg-refund/30" />
            <span className="tabular">{ckb(refunded)} CKB returned</span>
          </div>
        </div>
      )}
    </div>
  );
}
