import { runtime } from '@/server/runtime';
import { demoOnly, fail, json } from '../../../_util';

export const dynamic = 'force-dynamic';

/** Approval mode: { pledgeId } approves one held pledge; { majority: true } is the demo control. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = demoOnly(); if (d) return d;
  try {
    const id = (await params).id;
    const b = await req.json().catch(() => ({}));
    const { engine } = runtime();
    if (b.majority) engine.approveMajority(id); else engine.approve(id, String(b.pledgeId));
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
