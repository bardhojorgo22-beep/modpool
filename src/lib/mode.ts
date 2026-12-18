import type { Mode } from './types';
/** The single switch: NEXT_PUBLIC_MODPOOL_MODE=live|demo (default demo). Inlined at build time. */
export const MODE: Mode = process.env.NEXT_PUBLIC_MODPOOL_MODE === 'live' ? 'live' : 'demo';
