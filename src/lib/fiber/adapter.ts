import type { FiberInvoiceStatus } from '../types';

/**
 * The only surface the campaign engine needs from Fiber. Implemented by:
 *  - FnnAdapter (live): real fnn v0.10.1 JSON-RPC, creator node C + backer node B
 *  - SimAdapter (demo): in-memory simulation with latencies measured in EVIDENCE.md
 */
export interface FiberAdapter {
  readonly kind: 'fnn' | 'sim';
  /** Creator node issues a HOLD invoice for sha256(preimage) = paymentHash. */
  createHoldInvoice(args: { amount: number; paymentHash: string; description: string; expirySec: number; finalExpiryDeltaMs: number }): Promise<{ invoice: string }>;
  invoiceStatus(paymentHash: string): Promise<FiberInvoiceStatus>;
  /** Creator reveals the preimage: held funds settle to the creator. */
  settle(paymentHash: string, preimage: string): Promise<void>;
  /** Creator releases the hold: the backer's funds return to them. */
  cancel(paymentHash: string): Promise<void>;
  /** Backer wallet pays the invoice (live: local node B over an explicit route). */
  payAsBacker(invoice: string, paymentHash: string): Promise<void>;
}

export async function newSecret(): Promise<{ preimage: string; paymentHash: string }> {
  const pre = new Uint8Array(32);
  globalThis.crypto.getRandomValues(pre);
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', pre));
  return { preimage: toHex(pre), paymentHash: toHex(hash) };
}

export async function sha256Hex(hex0x: string): Promise<string> {
  const bytes = fromHex(hex0x);
  return toHex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)));
}

export function toHex(b: Uint8Array): string {
  return '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
export function fromHex(h: string): Uint8Array<ArrayBuffer> {
  const s = h.replace(/^0x/, '');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}
