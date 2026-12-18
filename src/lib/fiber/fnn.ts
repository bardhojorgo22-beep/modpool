// Live adapter: real fnn v0.10.1 JSON-RPC. Server-side only.
import type { FiberAdapter } from './adapter';
import type { FiberInvoiceStatus } from '../types';

export class FnnRpcError extends Error {
  constructor(public method: string, message: string) {
    super(`${method}: ${message}`);
  }
}

export async function fnnCall<T = any>(url: string, method: string, params: object = {}, timeoutMs = 10_000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: Date.now(), jsonrpc: '2.0', method, params: [params] }),
      signal: ctl.signal,
      cache: 'no-store',
    });
    const body = await res.json();
    if (body.error) throw new FnnRpcError(method, body.error.message);
    return body.result as T;
  } finally {
    clearTimeout(t);
  }
}

const hex = (n: number | bigint) => '0x' + BigInt(n).toString(16);

export class FnnAdapter implements FiberAdapter {
  readonly kind = 'fnn' as const;
  private route?: { creatorPubkey: string; outpoint: string };

  constructor(private creatorRpc: string, private backerRpc: string) {}

  async createHoldInvoice({ amount, paymentHash, description, expirySec, finalExpiryDeltaMs }: Parameters<FiberAdapter['createHoldInvoice']>[0]) {
    const r = await fnnCall<{ invoice_address: string }>(this.creatorRpc, 'new_invoice', {
      amount: hex(amount),
      currency: 'Fibt',
      description,
      payment_hash: paymentHash, // hash only => HOLD invoice
      hash_algorithm: 'sha256',
      expiry: hex(expirySec),
      final_expiry_delta: hex(finalExpiryDeltaMs),
    });
    return { invoice: r.invoice_address };
  }

  async invoiceStatus(paymentHash: string): Promise<FiberInvoiceStatus> {
    const r = await fnnCall<{ status: FiberInvoiceStatus }>(this.creatorRpc, 'get_invoice', { payment_hash: paymentHash });
    return r.status;
  }

  async settle(paymentHash: string, preimage: string) {
    await fnnCall(this.creatorRpc, 'settle_invoice', { payment_hash: paymentHash, payment_preimage: preimage });
  }

  async cancel(paymentHash: string) {
    await fnnCall(this.creatorRpc, 'cancel_invoice', { payment_hash: paymentHash });
  }

  /** Explicit one-hop route over the direct B->C channel (see EVIDENCE.md finding 3). */
  async payAsBacker(invoice: string, paymentHash: string) {
    const route = await this.directRoute();
    const parsed = (await fnnCall<{ invoice: any }>(this.backerRpc, 'parse_invoice', { invoice })).invoice;
    const fe = parsed.data.attrs.find((a: any) => a.final_htlc_minimum_expiry_delta)?.final_htlc_minimum_expiry_delta;
    const { router_hops } = await fnnCall<{ router_hops: unknown[] }>(this.backerRpc, 'build_router', {
      hops_info: [{ pubkey: route.creatorPubkey, channel_outpoint: route.outpoint }],
      amount: parsed.amount,
      final_tlc_expiry_delta: fe,
    });
    await fnnCall(this.backerRpc, 'send_payment_with_router', { router: router_hops, invoice, payment_hash: paymentHash });
  }

  private async directRoute() {
    if (this.route) return this.route;
    const ci = await fnnCall<{ pubkey: string }>(this.creatorRpc, 'node_info');
    const { channels } = await fnnCall<{ channels: any[] }>(this.backerRpc, 'list_channels', { pubkey: ci.pubkey });
    const ch = channels.find((c) => /READY/i.test(c.state.state_name));
    if (!ch) throw new Error('no ChannelReady channel between backer node B and creator node C');
    return (this.route = { creatorPubkey: ci.pubkey, outpoint: ch.channel_outpoint });
  }

  async nodeStatus() {
    const [c, b] = await Promise.all([
      fnnCall<any>(this.creatorRpc, 'node_info', {}, 3000),
      fnnCall<any>(this.backerRpc, 'node_info', {}, 3000),
    ]);
    const { channels } = await fnnCall<{ channels: any[] }>(this.backerRpc, 'list_channels', { pubkey: c.pubkey }, 3000);
    const ch = channels.find((x) => /READY/i.test(x.state.state_name));
    return {
      version: c.version as string,
      creatorPubkey: c.pubkey as string,
      backerPubkey: b.pubkey as string,
      channel: ch
        ? { id: ch.channel_id as string, outpoint: ch.channel_outpoint as string, backerLocal: Number(BigInt(ch.local_balance)), creatorSide: Number(BigInt(ch.remote_balance)), heldTlc: Number(BigInt(ch.offered_tlc_balance)) }
        : null,
    };
  }
}
