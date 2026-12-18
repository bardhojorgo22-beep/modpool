import { runtime } from '@/server/runtime';
import { demoOnly } from '../../../_util';

export const dynamic = 'force-dynamic';

/** Server-sent events: a full snapshot on connect and after every real invoice/campaign state change. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = demoOnly(); if (d) return d;
  const id = (await params).id;
  const { engine } = runtime();
  if (!engine.snapshot(id)) return new Response('not found', { status: 404 });
  const enc = new TextEncoder();
  let off: (() => void) | undefined;
  let hb: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(ctl) {
      const send = (event: string, data: unknown) => {
        try { ctl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { cleanup(); }
      };
      const cleanup = () => { off?.(); clearInterval(hb); };
      send('snapshot', { snapshot: engine.snapshot(id) });
      off = engine.on((e) => { if (e.campaignId === id) send('snapshot', { snapshot: engine.snapshot(id), event: e }); });
      hb = setInterval(() => send('ping', { t: Date.now() }), 15_000);
      req.signal.addEventListener('abort', () => { cleanup(); try { ctl.close(); } catch {} });
    },
    cancel() { off?.(); clearInterval(hb); },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' } });
}
