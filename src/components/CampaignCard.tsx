'use client';
import Link from 'next/link';
import { useNow } from '@/client/data';
import { CampaignBadge, ckb, ITEM_ACCENT, ITEM_NAME, ItemGlyph, timeLeft } from '@/components/ui';
import type { CampaignSnapshot } from '@/lib/types';

export function CampaignCard({ snap, i }: { snap: CampaignSnapshot; i: number }) {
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
