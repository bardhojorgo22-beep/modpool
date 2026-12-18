'use client';
import Link from 'next/link';
import { useAttractLoop } from '@/client/attract';
import { useCampaignList, useNow } from '@/client/data';
import { BenchStage } from '@/components/BenchStage';
import { CampaignBadge, ckb, Header, ITEM_ACCENT, ITEM_NAME, ItemGlyph, timeLeft } from '@/components/ui';
import { MODE } from '@/lib/mode';
import type { CampaignSnapshot } from '@/lib/types';

export default function Home() {
  const preview = useAttractLoop();
  const list = useCampaignList();
  return (
    <div className="min-h-dvh">
      <Header />
      <section className="relative h-[86vh] min-h-[620px] overflow-hidden border-b hairline">
        <BenchStage snap={preview} hud={false} offsetX={0.17} className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(5,7,11,0.92)_0%,rgba(5,7,11,0.55)_34%,rgba(5,7,11,0)_60%)]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink to-transparent" />
        <div className="relative mx-auto flex h-full max-w-[1480px] flex-col justify-center px-5 lg:px-8">
          <div className="max-w-[560px]">
            <div className="eyebrow rise">All-or-nothing crowdfunding on Fiber</div>
            <h1 className="rise mt-4 font-display text-[52px] font-semibold leading-[0.98] tracking-[-0.035em] sm:text-[72px]" style={{ animationDelay: '.05s' }}>
              Pool money.<br /><span className="bg-gradient-to-r from-[#8ff0ff] via-cyan to-[#ffe2a6] bg-clip-text text-transparent">Get mods built.</span>
            </h1>
            <p className="rise mt-6 max-w-[48ch] text-[16.5px] leading-relaxed text-muted" style={{ animationDelay: '.1s' }}>
              Creators post a goal: ten new swords, a shield set, a mining rework. Backers pledge tiny amounts. Every pledge is a <span className="text-fg">Fiber hold invoice</span>, so the money is locked, not spent. Hit the goal and the creator is paid. Miss it and everyone is refunded. No middleman, and no card fees eating a 2 CKB pledge.
            </p>
            <div className="pointer-events-auto rise mt-8 flex flex-wrap gap-3" style={{ animationDelay: '.15s' }}>
              <Link href="#campaigns" className="btn-primary rounded-xl px-5 py-3 font-display text-[15px] font-semibold">Browse campaigns</Link>
              <Link href="/new" className="btn-ghost rounded-xl px-5 py-3 font-display text-[15px] font-medium">Start a campaign</Link>
            </div>
            <div className="rise mt-10 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11.5px] text-dim" style={{ animationDelay: '.2s' }}>
              <span><span className="text-cyan">~127 ms</span> to lock a pledge</span>
              <span><span className="text-gold">~34 ms</span> to settle</span>
              <span><span className="text-refund">~119 ms</span> to refund</span>
              <span className="text-dim/80">measured on fnn v0.10.1 testnet nodes</span>
            </div>
          </div>
        </div>
        <div className="pointer-events-none absolute bottom-6 right-6 flex items-center gap-2">
          <span className="sim-stripes rounded-md border border-[#ffbe5c]/50 px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#ffcf85]">Preview loop · simulated</span>
        </div>
      </section>

      <section id="campaigns" className="mx-auto max-w-[1480px] px-5 py-16 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="eyebrow">{MODE === 'live' ? 'Live on Fiber testnet' : 'Demo campaigns · simulated pledges'}</div>
            <h2 className="mt-2 font-display text-[34px] font-semibold tracking-tight">Campaigns on the bench</h2>
          </div>
          <Link href="/new" className="btn-ghost hidden rounded-xl px-4 py-2.5 text-[14px] sm:block">+ New campaign</Link>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {list === undefined
            ? Array.from({ length: 4 }, (_, i) => <div key={i} className="surface shimmer h-[300px] rounded-2xl" />)
            : list.map((s, i) => <CampaignCard key={s.campaign.id} snap={s} i={i} />)}
        </div>
      </section>

      <section id="how" className="border-t hairline bg-ink-2/50">
        <div className="mx-auto grid max-w-[1480px] gap-10 px-5 py-16 lg:grid-cols-[1.1fr_1fr] lg:px-8">
          <div>
            <div className="eyebrow">How it works</div>
            <h2 className="mt-2 font-display text-[34px] font-semibold tracking-tight">Locked, not spent.</h2>
            <ol className="mt-8 grid gap-4">
              {[
                ['01', 'Pledge', 'You pay a hold invoice for your pledge. Each one locks your funds in a Fiber channel, but the creator can’t claim them yet.'],
                ['02', 'Goal reached', 'The server reveals each pledge’s secret. Every hold settles together and the creator is paid in milliseconds.'],
                ['03', 'Deadline missed', 'Every hold is cancelled. Your funds come straight back: no refund requests, no chargebacks, no waiting.'],
              ].map(([n, k, v]) => (
                <li key={n} className="surface flex gap-5 rounded-2xl p-5">
                  <span className="font-mono text-[12px] text-cyan">{n}</span>
                  <div><div className="font-display text-[17px] font-semibold">{k}</div><p className="mt-1 text-[14px] leading-relaxed text-muted">{v}</p></div>
                </li>
              ))}
            </ol>
          </div>
          <div className="surface self-start rounded-2xl p-6">
            <div className="eyebrow">Why Fiber</div>
            <h3 className="mt-2 font-display text-[22px] font-semibold">Small pledges die on cards.</h3>
            <p className="mt-3 text-[14px] leading-relaxed text-muted">
              Mod communities run on many small backers, and plenty of creators can’t get Stripe or PayPal at all. A 2-unit pledge on a card loses a big share to fixed fees, and refunding a failed campaign costs money again. Fiber is a payment-channel network on CKB: a pledge is one off-chain hold invoice, refunds are a cancel, and there is no platform in the middle holding funds.
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              {[['1', 'hold invoice per pledge'], ['N', 'settled or cancelled together'], ['0', 'custodians in between']].map(([a, b]) => (
                <div key={b} className="rounded-xl border hairline bg-black/20 p-3"><div className="font-display text-[26px] font-semibold text-cyan">{a}</div><div className="mt-1 text-[11.5px] leading-snug text-muted">{b}</div></div>
              ))}
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-dim">Trust assumption: the Modpool server holds each pledge’s secret and decides to settle or cancel by the published rule. See the README.</p>
          </div>
        </div>
      </section>

      <footer className="border-t hairline">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-5 py-8 text-[12.5px] text-dim lg:px-8">
          <span>Modpool · built for the Fiber Network Product Hackathon · MIT</span>
          <span>{MODE === 'live' ? 'Live mode: real fnn v0.10.1 nodes on CKB testnet' : 'Demo mode: all pledges on this page are simulated'}</span>
        </div>
      </footer>
    </div>
  );
}

function CampaignCard({ snap, i }: { snap: CampaignSnapshot; i: number }) {
  const now = useNow(1000);
  const { campaign: c, totals: t } = snap;
  const pct = Math.min(100, (t.held / c.goal) * 100);
  const accent = ITEM_ACCENT[c.item];
  return (
    <Link href={`/c/${c.id}`} className="surface rise group relative flex flex-col overflow-hidden rounded-2xl transition hover:-translate-y-0.5 hover:border-white/15" style={{ animationDelay: `${i * 0.05}s` }}>
      <div className="relative grid h-36 place-items-center overflow-hidden border-b hairline bg-[radial-gradient(ellipse_at_50%_120%,rgba(69,219,255,0.12),transparent_60%)]">
        <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:22px_22px]" />
        <span style={{ color: accent }}><ItemGlyph item={c.item} className="relative h-20 w-20 drop-shadow-[0_0_18px_currentColor] transition duration-500 group-hover:scale-110" /></span>
        <span className="absolute left-3 top-3 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">{ITEM_NAME[c.item]}</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2"><span className="text-[12px] text-muted">by {c.creator}</span><CampaignBadge status={c.status} /></div>
        <h3 className="mt-2.5 font-display text-[17px] font-semibold leading-snug">{c.title}</h3>
        <div className="mt-auto pt-5">
          <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.status.startsWith('refund') ? '#ff7a55' : c.status === 'funding' ? accent : '#ffd98a' }} /></div>
          <div className="mt-2.5 flex items-center justify-between font-mono text-[11.5px]">
            <span className="text-fg/90 tabular">{ckb(t.held, 1)} <span className="text-dim">/ {ckb(c.goal, 0)} CKB</span></span>
            <span className="text-dim">{c.status === 'funding' ? timeLeft(c.deadline - now) : `${t.backers} backers`}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
