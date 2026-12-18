import { MODE } from '@/lib/mode';
import { runtime } from '@/server/runtime';
import { json } from '../_util';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (MODE !== 'live') return json({ mode: 'demo' });
  try { return json({ mode: 'live', ok: true, ...(await runtime().fnn.nodeStatus()) }); }
  catch (e) { return json({ mode: 'live', ok: false, error: (e as Error).message }); }
}
