'use client';
import Link from 'next/link';
import { MODE } from '@/lib/mode';
import type { CampaignStatus, ItemType, PledgeStatus } from '@/lib/types';
import { useNodeStatus } from '@/client/data';

export const ckb = (shannons: number, digits = 2) => (shannons / 1e8).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export function timeLeft(ms: number) {
  if (ms <= 0) return 'ended';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function ago(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return 'now';
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7beaff" /><stop offset="1" stopColor="#2aa9db" /></linearGradient>
      </defs>
      <path d="M16 2.5 28 9.3v13.4L16 29.5 4 22.7V9.3z" fill="none" stroke="url(#lg)" strokeWidth="1.6" />
      <path d="M10 12.5h12M10 16h12M10 19.5h7" stroke="url(#lg)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="21" cy="19.5" r="1.6" fill="#ffd98a" />
    </svg>
  );
}

export function ModeBadge({ compact = false }: { compact?: boolean }) {
  const st = useNodeStatus();
  if (MODE === 'demo') {
    return (
      <span title="Demo mode: pledges, invoices and settlement are simulated in your browser. No real Fiber payments happen on this page."
        className="sim-stripes inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#ffbe5c]/50 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#ffcf85]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#ffbe5c]" />
        Simulated{!compact && <span className="hidden font-normal normal-case tracking-normal text-[#ffcf85]/75 sm:inline">· demo mode, no real payments</span>}
      </span>
    );
  }
  const ok = st?.ok;
  return (
    <span title={ok ? `fnn ${st?.version} · creator ${st?.creatorPubkey?.slice(0, 10)}… · backer ${st?.backerPubkey?.slice(0, 10)}…` : st?.error ?? 'checking nodes…'}
      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] ${ok ? 'border-mint/40 bg-mint/[0.06] text-mint' : 'border-refund/40 bg-refund/[0.06] text-refund'}`}>
      <span className="relative flex h-1.5 w-1.5"><span className={`absolute inset-0 rounded-full ${ok ? 'bg-mint ping-soft' : 'bg-refund'}`} /><span className={`relative h-1.5 w-1.5 rounded-full ${ok ? 'bg-mint' : 'bg-refund'}`} /></span>
      {ok ? 'Live' : 'Live · nodes offline'}{!compact && ok && <span className="hidden font-normal normal-case tracking-normal text-mint/75 sm:inline">· Fiber testnet, real hold invoices</span>}
    </span>
  );
}

export function Header() {
  return (
    <header className="relative z-20 border-b hairline bg-ink/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1480px] items-center gap-6 px-5 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo className="h-7 w-7" />
          <span className="font-display text-[19px] font-semibold tracking-tight">Modpool</span>
        </Link>
        <nav className="hidden items-center gap-1 text-[13.5px] text-muted md:flex">
          <Link href="/#campaigns" className="rounded-md px-3 py-1.5 hover:bg-white/[0.04] hover:text-fg">Campaigns</Link>
          <Link href="/new" className="rounded-md px-3 py-1.5 hover:bg-white/[0.04] hover:text-fg">Start a campaign</Link>
          <Link href="/#how" className="rounded-md px-3 py-1.5 hover:bg-white/[0.04] hover:text-fg">How it works</Link>
        </nav>
        <div className="ml-auto"><ModeBadge /></div>
      </div>
    </header>
  );
}

const PLEDGE_LABEL: Record<PledgeStatus, { label: string; cls: string; hint: string }> = {
  open: { label: 'Invoice open', cls: 'text-muted border-white/10 bg-white/[0.03]', hint: 'Hold invoice issued, waiting for payment' },
  received: { label: 'Held', cls: 'text-cyan border-cyan/30 bg-cyan/[0.07]', hint: 'Paid and locked in the channel: not spent yet' },
  paid: { label: 'Settled', cls: 'text-gold border-gold/30 bg-gold/[0.07]', hint: 'Preimage revealed: funds released to the creator' },
  cancelled: { label: 'Refunded', cls: 'text-refund border-refund/30 bg-refund/[0.07]', hint: 'Hold cancelled: funds returned to the backer' },
  expired: { label: 'Expired', cls: 'text-dim border-white/10 bg-white/[0.02]', hint: 'Invoice expired unpaid' },
};

export function PledgeBadge({ status, wasHeld = true }: { status: PledgeStatus; wasHeld?: boolean }) {
  const s = status === 'cancelled' && !wasHeld ? { label: 'Withdrawn', cls: 'text-dim border-white/10 bg-white/[0.02]', hint: 'Unpaid invoice cancelled' } : PLEDGE_LABEL[status];
  return <span title={s.hint} className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] ${s.cls}`}>{s.label}</span>;
}

export const CAMPAIGN_LABEL: Record<CampaignStatus, { label: string; cls: string }> = {
  funding: { label: 'Funding', cls: 'text-cyan border-cyan/30 bg-cyan/[0.06]' },
  approving: { label: 'Goal held · backers approving', cls: 'text-[#cfe9ff] border-white/25 bg-white/[0.06]' },
  settling: { label: 'Goal reached · settling', cls: 'text-gold border-gold/40 bg-gold/[0.08]' },
  settled: { label: 'Funded · creator paid', cls: 'text-gold border-gold/40 bg-gold/[0.08]' },
  refunding: { label: 'Missed · refunding', cls: 'text-refund border-refund/40 bg-refund/[0.08]' },
  refunded: { label: 'Missed · all refunded', cls: 'text-refund border-refund/40 bg-refund/[0.08]' },
};

export function CampaignBadge({ status }: { status: CampaignStatus }) {
  const s = CAMPAIGN_LABEL[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] ${s.cls}`}>{s.label}</span>;
}

export function ItemGlyph({ item, className = '' }: { item: ItemType; className?: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      {item === 'sword' && (<g {...common}><path d="M24 4 27 9v22h-6V9z" /><path d="M24 9v21" opacity=".6" /><path d="M14 32h20l-2 3H16z" /><path d="M22.5 35h3v6h-3z" /><path d="M24 41l2 3h-4z" /></g>)}
      {item === 'shield' && (<g {...common}><path d="M24 4 39 11l-2 15-13 18-13-18-2-15z" /><path d="M24 9l10 5-1.5 11L24 37l-8.5-12L14 14z" opacity=".55" /><circle cx="24" cy="21" r="3.5" /></g>)}
      {item === 'staff' && (<g {...common}><path d="M24 18v26" /><path d="M24 18c-5-2-6-8-3-12M24 18c5-2 6-8 3-12M24 18v-6" /><circle cx="24" cy="10" r="2.6" /><path d="M21 24h6M21.5 34h5" /></g>)}
      {item === 'pickaxe' && (<g {...common}><path d="M24 14v30" /><path d="M8 14c6-5 12-6 16-6s10 1 16 6" /><path d="M8 14c5-3 11-4 16-4" opacity=".5" /><rect x="21" y="9" width="6" height="7" rx="1" /></g>)}
    </svg>
  );
}

export const ITEM_ACCENT: Record<ItemType, string> = { sword: '#45dbff', shield: '#7a8cff', staff: '#b47bff', pickaxe: '#3dffd0' };
export const ITEM_NAME: Record<ItemType, string> = { sword: 'Sword', shield: 'Shield', staff: 'Staff', pickaxe: 'Pickaxe' };
