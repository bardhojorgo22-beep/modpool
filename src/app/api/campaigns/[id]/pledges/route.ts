import { runtime } from '@/server/runtime';
import { demoOnly, fail, json } from '../../../_util';

export const dynamic = 'force-dynamic';

/** Create one pledge = one hold invoice on creator node C. pay=true: backer node B pays it now. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = demoOnly(); if (d) return d;
  try {
    const b = await req.json();
    const r = await runtime().engine.createPledge((await params).id, { amountCkb: Number(b.amountCkb), backer: String(b.backer ?? ''), pay: b.pay !== false });
    return json(r, 201);
  } catch (e) { return fail(e); }
}
