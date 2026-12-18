import { MODE } from '@/lib/mode';

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
export const fail = (e: unknown, status = 400) => json({ error: e instanceof Error ? e.message : String(e) }, status);
/** API routes back LIVE mode only. In demo mode the browser runs the simulation itself. */
export const demoOnly = () => (MODE === 'live' ? null : json({ error: 'demo mode: campaigns are simulated in the browser, no server API' }, 404));
