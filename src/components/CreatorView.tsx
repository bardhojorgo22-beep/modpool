'use client';
import Link from 'next/link';
import { useCampaignList } from '@/client/data';
import { CampaignCard } from '@/components/CampaignCard';
import { ckb, Header } from '@/components/ui';
import { MODE } from '@/lib/mode';

/** A creator's page: every campaign they run and what actually settled to them. */
export function CreatorView({ name }: { name: string }) {
  const list = useCampaignList();
  const mine = (list ?? []).filter((s) => s.campaign.creator.toLowerCase() === name.toLowerCase());
  const paid = mine.reduce((a, s) => a + s.totals.paid, 0);
  const held = mine.filter((s) => s.campaign.status === 'funding' || s.campaign.status === 'approving').reduce((a, s) => a + s.totals.held, 0);
  const funded = mine.filter((s) => s.campaign.status === 'settled').length;
  const refunded = mine.filter((s) => s.campaign.status === 'refunded').length;
  const backers = mine.reduce((a, s) => a + s.totals.backers, 0);
  const initials = name.slice(0, 2).toUpperCase();
  return (
    <div className="min-h-dvh">
      <Header />
      <main className="mx-auto max-w-[1180px] px-5 pb-24 pt-12 lg:px-8">
        <div className="rise flex flex-wrap items-center gap-5">
          <div className="grid h-16 w-16 place-items-center rounded-2xl border border-cyan/30 bg-cyan/[0.06] font-display text-[22px] font-semibold text-cyan">{initials}</div>
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-dim">Creator</div>
            <h1 className="font-display text-[34px] font-semibold leading-tight">{name}</h1>
          </div>
          <Link href="/new" className="btn-primary ml-auto rounded-xl px-5 py-3 text-[14px] font-medium">Start a campaign</Link>
        </div>

        <div className="rise mt-8 grid grid-cols-2 gap-3 md:grid-cols-5" style={{ animationDelay: '.05s' }}>
          {[
            ['Settled to you', `${ckb(paid, 1)} CKB`, 'text-gold'],
            ['Locked in holds', `${ckb(held, 1)} CKB`, 'text-cyan'],
            ['Funded', String(funded), 'text-fg'],
            ['Refunded', String(refunded), 'text-refund'],
            ['Backers', String(backers), 'text-fg'],
          ].map(([k, v, cls]) => (
            <div key={k} className="surface rounded-2xl p-4">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim">{k}</div>
              <div className={`mt-2 font-display text-[24px] font-semibold tabular ${cls}`}>{v}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[12.5px] text-dim">
          {MODE === 'live'
            ? 'Live mode: "Settled to you" counts hold invoices your Fiber node settled (status Paid). Locked funds are held in invoices your node has not claimed yet.'
            : 'Demo mode: these numbers come from simulated pledges. Nothing here is real money.'}
        </p>

        <h2 className="mt-12 font-mono text-[11px] uppercase tracking-[0.2em] text-dim">Campaigns · {mine.length}</h2>
        {list === undefined ? (
          <div className="mt-4 text-muted">Loading…</div>
        ) : mine.length === 0 ? (
          <div className="surface mt-4 rounded-2xl p-8 text-center text-muted">No campaigns by {name} yet.</div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((s, i) => <CampaignCard key={s.campaign.id} snap={s} i={i} />)}
          </div>
        )}
      </main>
    </div>
  );
}
