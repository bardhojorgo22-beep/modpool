'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { data } from '@/client/data';
import { Header, ITEM_ACCENT, ITEM_NAME, ItemGlyph, ModeBadge } from '@/components/ui';
import { MODE } from '@/lib/mode';
import { ITEM_TYPES, type ItemType } from '@/lib/types';

const DEADLINES: [string, number][] = [['2 min', 120_000], ['10 min', 600_000], ['1 hour', 3600_000], ['1 day', 86400_000], ['3 days', 3 * 86400_000], ['7 days', 7 * 86400_000]];

export default function NewCampaign() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [blurb, setBlurb] = useState('');
  const [item, setItem] = useState<ItemType>('sword');
  const [goal, setGoal] = useState('25');
  const [deadline, setDeadline] = useState(DEADLINES[3][1]);
  const [release, setRelease] = useState<'auto' | 'approval'>('auto');
  const [windowSec, setWindowSec] = useState(180);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const c = await data.create({ title, creator, blurb, item, goalCkb: Number(goal), deadline: Date.now() + deadline, release, approvalWindowSec: windowSec });
      router.push(`/c/${c.id}`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <div className="min-h-dvh">
      <Header />
      <main className="mx-auto max-w-[880px] px-5 py-14">
        <div className="eyebrow">Creator</div>
        <h1 className="mt-2 font-display text-[40px] font-semibold tracking-tight">Start a campaign</h1>
        <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-muted">Set a goal and a deadline. Every pledge becomes a hold invoice on your node. You are paid only if the goal is reached in time; otherwise every backer is refunded automatically.</p>
        {MODE === 'demo' && <div className="mt-5"><ModeBadge /> <span className="ml-2 text-[12.5px] text-dim">This campaign lives only in your browser tab.</span></div>}

        <form onSubmit={submit} className="surface mt-10 grid gap-7 rounded-2xl p-6 lg:p-8">
          <Field label="What are you building?">
            <input required minLength={3} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 10 new swords for the Neon Foundry mod" className="field w-full px-3.5 py-3 text-[15px] outline-none placeholder:text-dim" />
          </Field>
          <div className="grid gap-7 sm:grid-cols-2">
            <Field label="Creator handle"><input value={creator} maxLength={32} onChange={(e) => setCreator(e.target.value)} placeholder="your.handle" className="field w-full px-3.5 py-3 text-[15px] outline-none placeholder:text-dim" /></Field>
            <Field label="Goal">
              <label className="field flex items-center px-3.5"><input required inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^0-9.]/g, ''))} className="w-full bg-transparent py-3 text-[15px] outline-none" /><span className="text-[13px] text-dim">CKB</span></label>
            </Field>
          </div>
          <Field label="Item on the bench">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ITEM_TYPES.map((t) => (
                <button type="button" key={t} onClick={() => setItem(t)} className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition ${item === t ? 'glow-cyan border-cyan/60 bg-cyan/[0.06]' : 'border-line-2 bg-white/[0.02] hover:bg-white/[0.04]'}`}>
                  <span style={{ color: ITEM_ACCENT[t] }}><ItemGlyph item={t} className="h-12 w-12" /></span>
                  <span className="text-[13px] font-medium">{ITEM_NAME[t]}</span>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Deadline">
            <div className="flex flex-wrap gap-2">
              {DEADLINES.map(([l, ms]) => (
                <button type="button" key={l} onClick={() => setDeadline(ms)} className={`rounded-lg border px-3.5 py-2 font-mono text-[12.5px] transition ${deadline === ms ? 'border-cyan/60 bg-cyan/[0.08] text-fg' : 'border-line-2 text-muted hover:text-fg'}`}>{l}</button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-dim">Hold invoices can lock funds for at most 14 days, so deadlines are capped at 13.</p>
          </Field>
          <Field label="Release">
            <div className="grid gap-3 sm:grid-cols-2">
              {([['auto', 'Automatic at goal', 'Every hold settles the moment the goal is held.'], ['approval', 'Backers approve release', 'Funds stay locked at goal until backers holding a majority approve. No majority in time: everyone is refunded.']] as const).map(([k, t, d]) => (
                <button type="button" key={k} onClick={() => setRelease(k)} className={`rounded-xl border p-4 text-left transition ${release === k ? 'glow-cyan border-cyan/60 bg-cyan/[0.06]' : 'border-line-2 bg-white/[0.02] hover:bg-white/[0.04]'}`}>
                  <div className="text-[14px] font-medium">{t}</div><div className="mt-1 text-[12.5px] leading-relaxed text-muted">{d}</div>
                </button>
              ))}
            </div>
            {release === 'approval' && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] text-dim">Approval window:</span>
                {[['1 min', 60], ['3 min', 180], ['15 min', 900], ['1 hour', 3600]].map(([l, v]) => (
                  <button type="button" key={l} onClick={() => setWindowSec(v as number)} className={`rounded-lg border px-3 py-1.5 font-mono text-[12px] ${windowSec === v ? 'border-cyan/60 bg-cyan/[0.08] text-fg' : 'border-line-2 text-muted hover:text-fg'}`}>{l}</button>
                ))}
              </div>
            )}
          </Field>
          <Field label="Pitch (optional)">
            <textarea value={blurb} onChange={(e) => setBlurb(e.target.value)} rows={3} maxLength={400} placeholder="What backers get, and when." className="field w-full resize-none px-3.5 py-3 text-[14.5px] outline-none placeholder:text-dim" />
          </Field>
          {err && <p className="text-[13px] text-refund">{err}</p>}
          <div className="flex items-center justify-between gap-4">
            <span className="text-[12.5px] text-dim">{MODE === 'live' ? 'Pledges will be real hold invoices on creator node C (testnet).' : 'Demo mode: pledges will be simulated.'}</span>
            <button disabled={busy} className="btn-primary rounded-xl px-6 py-3 font-display text-[15px] font-semibold">{busy ? 'Creating…' : 'Put it on the bench'}</button>
          </div>
        </form>
      </main>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><div className="mb-2.5 text-[13px] font-medium text-fg/85">{label}</div>{children}</div>;
}
