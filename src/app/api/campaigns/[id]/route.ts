import { runtime } from '@/server/runtime';
import { demoOnly, json } from '../../_util';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = demoOnly(); if (d) return d;
  const s = runtime().engine.snapshot((await params).id);
  return s ? json(s) : json({ error: 'not found' }, 404);
}
