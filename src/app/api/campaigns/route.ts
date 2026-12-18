import { runtime } from '@/server/runtime';
import { demoOnly, fail, json } from '../_util';

export const dynamic = 'force-dynamic';

export async function GET() {
  return demoOnly() ?? json(runtime().engine.list());
}

export async function POST(req: Request) {
  const d = demoOnly(); if (d) return d;
  try {
    const b = await req.json();
    const c = runtime().engine.createCampaign({ title: b.title, creator: b.creator, blurb: b.blurb, item: b.item, goalCkb: Number(b.goalCkb), deadline: Number(b.deadline), release: b.release, approvalWindowSec: b.approvalWindowSec ? Number(b.approvalWindowSec) : undefined });
    return json(c, 201);
  } catch (e) { return fail(e); }
}
