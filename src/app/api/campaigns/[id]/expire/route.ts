import { runtime } from '@/server/runtime';
import { demoOnly, fail, json } from '../../../_util';

export const dynamic = 'force-dynamic';

/** Demo control for the video: end a funding campaign now; the real cancel/refund path follows. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = demoOnly(); if (d) return d;
  try { runtime().engine.expireNow((await params).id); return json({ ok: true }); } catch (e) { return fail(e); }
}
