'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { data, useCampaign, useNow } from '@/client/data';
import { MODE } from '@/lib/mode';
import type { CampaignSnapshot } from '@/lib/types';
import { BenchStage } from './BenchStage';
import { ago, CampaignBadge, ckb, Header, ITEM_ACCENT, ItemGlyph, PledgeBadge, timeLeft } from './ui';

const PRESETS = [1, 3, 5, 10];

export function CampaignView({ id }: { id: string }) {
  const { snap } = useCampaign(id);
  const [stage, setStage] = useState(false);
  const [missing, setMissing] = useState(false);
  useEffect(() => { setStage(new URLSearchParams(window.location.search).has('stage')); }, []);
  useEffect(() => { const t = setTimeout(() => !snap && setMissing(true), 4000); return () => clearTimeout(t); }, [snap]);

  useHotkeys(id, snap?.campaign.status === 'funding');
  if (stage) return <BenchStage snap={snap} className="h-dvh w-full" />;

  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div className="relative h-[62vh] border-b hairline lg:sticky lg:top-0 lg:h-[calc(100dvh-64px)] lg:border-b-0 lg:border-r">
          <BenchStage snap={snap} className="absolute inset-0" />
        </div>
        <aside className="scrollbar-thin bg-ink-2/60 lg:h-[calc(100dvh-64px)] lg:overflow-y-auto">
          {snap ? <Panel snap={snap} /> : <div className="p-8 text-sm text-muted">{missing ? <>Campaign not found. <Link className="text-cyan" href="/">Back to campaigns</Link></> : 'Loading campaign…'}</div>}
        </aside>
      </main>
    </div>
  );
}

/** Recording hotkeys: F = fire to goal, S = fire 3 small, E = end deadline. Ignored while typing. */
function useHotkeys(id: string, open: boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!open || e.metaKey || e.ctrlKey || e.altKey || t.closest('input,textarea')) return;
      const k = e.key.toLowerCase();
      if (k === 'f') void data.fire(id, 7, true).catch(() => {});
      if (k === 's') void data.fire(id, 3, false).catch(() => {});
      if (k === 'e') void data.expire(id).catch(() => {});
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, open]);
}

function Panel({ snap }: { snap: CampaignSnapshot }) {
  const now = useNow(250);
  const { campaign: c, totals: t } = snap;
  const left = c.deadline - now;
  const pct = Math.min(100, (t.held / c.goal) * 100);
  const accent = ITEM_ACCENT[c.item];
  const feed = useMemo(() => [...snap.pledges].reverse(), [snap.pledges]);

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-7">
      <div className="rise">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[13px] text-muted">
            <span className="grid h-8 w-8 place-items-center rounded-lg border hairline bg-white/[0.02]" style={{ color: accent }}><ItemGlyph item={c.item} className="h-5 w-5" /></span>
            by <span className="font-medium text-fg">{c.creator}</span>
          </div>
          <CampaignBadge status={c.status} />
        </div>
        <h1 className="mt-4 font-display text-[28px] font-semibold leading-[1.1] tracking-tight">{c.title}</h1>
        {c.blurb && <p className="mt-3 text-[14.5px] leading-relaxed text-muted">{c.blurb}</p>}
      </div>

      <div className="surface rise rounded-2xl p-5" style={{ animationDelay: '.05s' }}>
        <div className="grid grid-cols-3 gap-4">
          <Stat label="Held" value={`${ckb(t.held, 1)}`} unit="CKB" />
          <Stat label="Backers" value={String(t.backers)} />
          <Stat label={c.status === 'funding' ? 'Time left' : 'Closed'} value={c.status === 'funding' ? timeLeft(left) : (c.closedAt ? ago(c.closedAt, now) + ' ago' : '…')} />
        </div>
        <div className="relative mt-5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out"
            style={{ width: `${pct}%`, background: c.status.startsWith('refund') ? '#ff7a55' : c.status === 'funding' ? `linear-gradient(90deg, ${accent}99, ${accent})` : 'linear-gradient(90deg,#ffcf70,#ffe7b0)' }} />
        </div>
        <div className="mt-2 flex justify-between font-mono text-[11px] text-dim">
          <span>{Math.round(pct)}% of {ckb(c.goal, 0)} CKB</span>
          <span>all-or-nothing</span>
        </div>
      </div>

      <PledgeBox snap={snap} />

      <div className="rise" style={{ animationDelay: '.12s' }}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="eyebrow">Pledges · live invoice states</h2>
          <span className="font-mono text-[11px] text-dim">{snap.pledges.length} total</span>
        </div>
        {feed.length === 0 ? (
          <div className="rounded-xl border border-dashed hairline p-6 text-center text-[13px] text-dim">No pledges yet. The first one starts the assembly.</div>
        ) : (
          <ul className="flex flex-col divide-y divide-white/[0.05] overflow-hidden rounded-xl border hairline bg-black/20">
            {feed.slice(0, 40).map((p) => (
              <li key={p.id} className="rise flex items-center gap-3 px-3.5 py-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[0.05] font-mono text-[11px] uppercase text-muted">{p.backer.slice(0, 2)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[13.5px]"><span className="truncate font-medium">{p.backer}</span><span className="font-mono text-[12.5px] text-fg/80 tabular">{ckb(p.amount)} CKB</span></div>
                  <div className="truncate font-mono text-[10.5px] text-dim" title={p.paymentHash}>hash {p.paymentHash.slice(0, 12)}…{p.paymentHash.slice(-6)}{p.lastError ? ` · retrying: ${p.lastError}` : ''}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <PledgeBadge status={p.status} wasHeld={!!p.receivedAt} />
                  <span className="font-mono text-[10.5px] text-dim">{ago(p.updatedAt, now)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <DemoControls snap={snap} />
      <Explainer />
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-1"><span className="font-display text-[22px] font-semibold tabular">{value}</span>{unit && <span className="text-[12px] text-muted">{unit}</span>}</div>
    </div>
  );
}

function PledgeBox({ snap }: { snap: CampaignSnapshot }) {
  const [amount, setAmount] = useState(3);
  const [custom, setCustom] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const open = snap.campaign.status === 'funding';
  const value = custom ? Number(custom) : amount;

  async function submit() {
    if (!(value >= 0.1)) { setMsg({ ok: false, text: 'Enter at least 0.1 CKB' }); return; }
    setBusy(true); setMsg(undefined);
    try {
      await data.pledge(snap.campaign.id, value, name || 'you');
      setMsg({ ok: true, text: MODE === 'live' ? 'Hold invoice issued and paid by backer node B. Watch it lock in.' : 'Simulated hold invoice paid. Watch it lock in.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  }

  return (
    <div className="surface rise rounded-2xl p-5" style={{ animationDelay: '.08s' }}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[16px] font-semibold">Back this mod</h2>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-dim">{MODE === 'live' ? 'Fiber testnet' : 'Simulated'}</span>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {PRESETS.map((a) => (
          <button key={a} disabled={!open} onClick={() => { setAmount(a); setCustom(''); }}
            className={`rounded-xl border py-2.5 font-display text-[15px] font-semibold tabular transition ${!custom && amount === a ? 'glow-cyan border-cyan/60 bg-cyan/[0.08] text-fg' : 'border-line-2 bg-white/[0.02] text-muted hover:text-fg'}`}>
            {a}<span className="ml-0.5 text-[11px] font-normal text-muted">CKB</span>
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="field flex items-center px-3"><input disabled={!open} inputMode="decimal" placeholder="Custom" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9.]/g, ''))} className="w-full bg-transparent py-2.5 text-[14px] outline-none placeholder:text-dim" /><span className="text-[12px] text-dim">CKB</span></label>
        <label className="field flex items-center px-3"><input disabled={!open} placeholder="Your handle" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-transparent py-2.5 text-[14px] outline-none placeholder:text-dim" /></label>
      </div>
      <button onClick={submit} disabled={!open || busy} className="btn-primary mt-3 w-full rounded-xl py-3 font-display text-[15px] font-semibold">
        {!open ? 'Campaign closed' : busy ? 'Locking pledge…' : `Pledge ${Number.isFinite(value) ? value : 0} CKB`}
      </button>
      {msg && <p className={`mt-2.5 text-[12.5px] ${msg.ok ? 'text-mint' : 'text-refund'}`}>{msg.text}</p>}
      <p className="mt-3 text-[12px] leading-relaxed text-dim">
        Your pledge is a <span className="text-muted">Fiber hold invoice</span>: the money is locked in the channel, not spent. It settles to the creator only if the goal is reached by the deadline. Otherwise the hold is cancelled and it comes straight back.
        {MODE === 'live' ? ' In live mode the local backer node (fnn B) pays over a direct testnet channel.' : ' Demo mode: nothing is paid; the simulation uses latencies measured on real nodes.'}
      </p>
    </div>
  );
}

function DemoControls({ snap }: { snap: CampaignSnapshot }) {
  const [note, setNote] = useState('');
  const open = snap.campaign.status === 'funding';
  const run = (label: string, fn: () => Promise<unknown>) => async () => {
    setNote(`${label}…`);
    try { await fn(); setNote(`${label}: started`); } catch (e) { setNote((e as Error).message); }
  };
  return (
    <div className="rounded-2xl border border-dashed border-white/12 p-4">
      <div className="flex items-center justify-between">
        <h2 className="eyebrow">Demo controls</h2>
        <span className={`font-mono text-[10px] uppercase tracking-[0.14em] ${MODE === 'live' ? 'text-mint/80' : 'text-[#ffcf85]/80'}`}>{MODE === 'live' ? 'fires real pledges from node B' : 'simulated'}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-[12.5px]">
        <button disabled={!open} onClick={run('Firing to goal', () => data.fire(snap.campaign.id, 7, true))} className="btn-ghost rounded-lg px-2 py-2 disabled:opacity-40">Fire to goal</button>
        <button disabled={!open} onClick={run('Firing 3', () => data.fire(snap.campaign.id, 3, false))} className="btn-ghost rounded-lg px-2 py-2 disabled:opacity-40">Fire 3 small</button>
        <button disabled={!open} onClick={run('Expiring', () => data.expire(snap.campaign.id))} className="btn-ghost rounded-lg px-2 py-2 text-refund/90 disabled:opacity-40">End deadline</button>
      </div>
      <p className="mt-2 font-mono text-[10.5px] text-dim">{note || 'Hotkeys: F fire to goal · S fire 3 small · E end deadline. Add ?stage to the URL for a full-screen bench.'}</p>
    </div>
  );
}

function Explainer() {
  return (
    <div className="grid gap-3 pb-6 text-[12.5px] leading-relaxed text-muted">
      <h2 className="eyebrow">What happens to your pledge</h2>
      {[
        ['Held', 'You pay a hold invoice. The creator’s node accepts the payment but cannot claim it without a secret it hasn’t revealed.'],
        ['Settled', 'Goal reached: the server reveals each pledge’s secret and every hold settles together. The creator is paid.'],
        ['Refunded', 'Deadline missed: every hold is cancelled. Funds return to backers in about 120 ms, with no chargebacks and no fees to claw back.'],
      ].map(([k, v]) => (
        <div key={k} className="flex gap-3"><span className="w-16 shrink-0 font-mono text-[10.5px] uppercase tracking-[0.12em] text-fg/80">{k}</span><span>{v}</span></div>
      ))}
    </div>
  );
}
