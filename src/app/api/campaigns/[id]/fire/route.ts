import { fireLive } from '@/server/runtime';
import { demoOnly, fail, json } from '../../../_util';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = demoOnly(); if (d) return d;
  try {
    const b = await req.json().catch(() => ({}));
    const n = await fireLive((await params).id, Math.min(20, Math.max(1, Number(b.count) || 6)), b.toGoal !== false);
    return json({ firing: n }, 202);
  } catch (e) { return fail(e); }
}
