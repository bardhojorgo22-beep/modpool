// Demo adapter: SIMULATED Fiber. Nothing leaves the browser. Latencies are the p50
// values measured on real fnn nodes in EVIDENCE.md (0g), with jitter, so the scene
// moves at the speed the real thing moves.
import { sha256Hex, type FiberAdapter } from './adapter';
import type { FiberInvoiceStatus } from '../types';

interface SimInvoice { status: FiberInvoiceStatus; amount: number; expiresAt: number }

export const SIM_LATENCY = { holdMs: 127, settleMs: 34, cancelMs: 119 };

export class SimAdapter implements FiberAdapter {
  readonly kind = 'sim' as const;
  private invoices = new Map<string, SimInvoice>();
  constructor(private now: () => number = () => Date.now(), private jitter = true) {}

  private delay(ms: number) {
    const d = this.jitter ? ms * (0.7 + Math.random() * 0.8) : ms;
    return new Promise<void>((r) => setTimeout(r, d));
  }

  async createHoldInvoice({ amount, paymentHash, expirySec }: Parameters<FiberAdapter['createHoldInvoice']>[0]) {
    this.invoices.set(paymentHash, { status: 'Open', amount, expiresAt: this.now() + expirySec * 1000 });
    return { invoice: `fibt-sim1${paymentHash.slice(2, 40)}` };
  }

  async invoiceStatus(paymentHash: string): Promise<FiberInvoiceStatus> {
    const inv = this.invoices.get(paymentHash);
    if (!inv) throw new Error('invoice not found');
    if (inv.status === 'Open' && this.now() > inv.expiresAt) inv.status = 'Expired';
    return inv.status;
  }

  async settle(paymentHash: string, preimage: string) {
    const inv = this.invoices.get(paymentHash);
    if (!inv) throw new Error('invoice not found');
    if ((await sha256Hex(preimage)) !== paymentHash) throw new Error('preimage does not match payment hash');
    if (inv.status !== 'Received') throw new Error(`invoice can not be settled, current status: ${inv.status}`);
    await this.delay(SIM_LATENCY.settleMs);
    inv.status = 'Paid';
  }

  async cancel(paymentHash: string) {
    const inv = this.invoices.get(paymentHash);
    if (!inv) throw new Error('invoice not found');
    if (inv.status !== 'Open' && inv.status !== 'Received') throw new Error(`invoice can not be canceled, current status: ${inv.status}`);
    await this.delay(SIM_LATENCY.cancelMs);
    inv.status = 'Cancelled';
  }

  async payAsBacker(_invoice: string, paymentHash: string) {
    const inv = this.invoices.get(paymentHash);
    if (!inv) throw new Error('invoice not found');
    void this.delay(SIM_LATENCY.holdMs).then(() => {
      if (inv.status === 'Open') inv.status = 'Received';
    });
  }
}
