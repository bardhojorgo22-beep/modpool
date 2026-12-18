import { describe, expect, it } from 'vitest';
import { applyInvoiceStatus, canAcceptPledge, canTransition, decideCampaign, OPEN_TTL_MS, pledgeIntent, totals } from '@/lib/machine';
import type { PledgeStatus } from '@/lib/types';

const P = (status: PledgeStatus, amount = 10, extra: object = {}) => ({ status, amount, backer: 'b' + amount, receivedAt: status === 'open' ? undefined : 1, createdAt: 0, ...extra });

describe('pledge transitions', () => {
  it('maps Fiber statuses onto pledges', () => {
    expect(applyInvoiceStatus('open', 'Received')).toBe('received');
    expect(applyInvoiceStatus('received', 'Paid')).toBe('paid');
    expect(applyInvoiceStatus('received', 'Cancelled')).toBe('cancelled');
    expect(applyInvoiceStatus('open', 'Expired')).toBe('expired');
  });
  it('never moves backwards out of a final or held state', () => {
    expect(applyInvoiceStatus('paid', 'Received')).toBe('paid');
    expect(applyInvoiceStatus('cancelled', 'Open')).toBe('cancelled');
    expect(applyInvoiceStatus('received', 'Open')).toBe('received');
    expect(canTransition('paid', 'cancelled')).toBe(false);
    expect(canTransition('cancelled', 'paid')).toBe(false);
  });
  it('tolerates a missed Received poll (open -> paid)', () => {
    expect(applyInvoiceStatus('open', 'Paid')).toBe('paid');
  });
});

describe('totals', () => {
  it('counts held = received + paid, refunded only for pledges that were held', () => {
    const t = totals([P('received', 5), P('paid', 7), P('cancelled', 3), { ...P('cancelled', 100), receivedAt: undefined }, P('open', 2)]);
    expect(t.held).toBe(12);
    expect(t.paid).toBe(7);
    expect(t.refunded).toBe(3);
    expect(t.pending).toBe(2);
    expect(t.counts.cancelled).toBe(2);
  });
});

describe('campaign decision (all-or-nothing)', () => {
  const c = (status: any) => ({ status, goal: 20, deadline: 1000 });
  it('stays funding under goal before deadline', () => {
    expect(decideCampaign(c('funding'), [P('received', 10)], 500)).toBe('funding');
  });
  it('goes to settling the moment held funds reach the goal', () => {
    expect(decideCampaign(c('funding'), [P('received', 10), P('received', 10)], 500)).toBe('settling');
  });
  it('open (unpaid) invoices do not count toward the goal', () => {
    expect(decideCampaign(c('funding'), [P('received', 10), P('open', 50)], 500)).toBe('funding');
  });
  it('goes to refunding at the deadline under goal', () => {
    expect(decideCampaign(c('funding'), [P('received', 19)], 1000)).toBe('refunding');
  });
  it('goal reached exactly at deadline wins over refund', () => {
    expect(decideCampaign(c('funding'), [P('received', 20)], 1000)).toBe('settling');
  });
  it('settling -> settled only when nothing is open/received', () => {
    expect(decideCampaign(c('settling'), [P('paid', 10), P('received', 10)], 0)).toBe('settling');
    expect(decideCampaign(c('settling'), [P('paid', 10), P('paid', 10), P('cancelled', 1)], 0)).toBe('settled');
  });
  it('refunding -> refunded only when nothing is open/received', () => {
    expect(decideCampaign(c('refunding'), [P('cancelled', 10), P('open', 1)], 0)).toBe('refunding');
    expect(decideCampaign(c('refunding'), [P('cancelled', 10), P('expired', 1)], 0)).toBe('refunded');
  });
  it('final campaigns stay final', () => {
    expect(decideCampaign(c('settled'), [P('received', 10)], 5000)).toBe('settled');
    expect(decideCampaign(c('refunded'), [], 5000)).toBe('refunded');
  });
});

describe('pledge intents', () => {
  it('settling settles held pledges and withdraws unpaid invoices', () => {
    expect(pledgeIntent('settling', P('received'), 0)).toBe('settle');
    expect(pledgeIntent('settling', P('open'), 0)).toBe('cancel');
    expect(pledgeIntent('settling', P('paid'), 0)).toBe('none');
  });
  it('a late pledge on a settled campaign is still settled, not stranded', () => {
    expect(pledgeIntent('settled', P('received'), 0)).toBe('settle');
  });
  it('refunding cancels everything live', () => {
    expect(pledgeIntent('refunding', P('received'), 0)).toBe('cancel');
    expect(pledgeIntent('refunding', P('open'), 0)).toBe('cancel');
    expect(pledgeIntent('refunded', P('received'), 0)).toBe('cancel');
  });
  it('funding only withdraws stale unpaid invoices', () => {
    expect(pledgeIntent('funding', P('received'), 10 * OPEN_TTL_MS)).toBe('none');
    expect(pledgeIntent('funding', P('open'), OPEN_TTL_MS - 1)).toBe('none');
    expect(pledgeIntent('funding', P('open'), OPEN_TTL_MS + 1)).toBe('cancel');
  });
});

describe('accepting pledges', () => {
  it('rejects closed campaigns, past deadlines and the per-channel cap', () => {
    expect(canAcceptPledge({ status: 'settling', deadline: 10 }, [], 0, 100).ok).toBe(false);
    expect(canAcceptPledge({ status: 'funding', deadline: 10 }, [], 10, 100).ok).toBe(false);
    const full = Array.from({ length: 100 }, () => ({ status: 'received' as const }));
    expect(canAcceptPledge({ status: 'funding', deadline: 10 }, full, 0, 100).ok).toBe(false);
    expect(canAcceptPledge({ status: 'funding', deadline: 10 }, [...full.slice(1), { status: 'paid' as const }], 0, 100).ok).toBe(true);
  });
});

describe('approval-mode release', () => {
  const c = (status: any, approveBy?: number) => ({ status, goal: 20, deadline: 1000, release: 'approval' as const, approveBy });
  const A = (status: PledgeStatus, amount: number, approved = false) => ({ ...P(status, amount), approved });
  it('goal held -> approving (not settling)', () => {
    expect(decideCampaign(c('funding'), [A('received', 20)], 500)).toBe('approving');
  });
  it('strict majority of the held amount settles', () => {
    expect(decideCampaign(c('approving', 5000), [A('received', 10, true), A('received', 10)], 600)).toBe('approving'); // exactly 50%
    expect(decideCampaign(c('approving', 5000), [A('received', 11, true), A('received', 10)], 600)).toBe('settling');
  });
  it('window ends without majority -> refunding', () => {
    expect(decideCampaign(c('approving', 5000), [A('received', 5, true), A('received', 15)], 5000)).toBe('refunding');
  });
  it('held funds stay locked while voting; unpaid invoices are withdrawn', () => {
    expect(pledgeIntent('approving', P('received'), 0)).toBe('none');
    expect(pledgeIntent('approving', P('open'), 0)).toBe('cancel');
  });
  it('approving campaigns accept no new pledges', () => {
    expect(canAcceptPledge({ status: 'approving', deadline: 10_000 }, [], 0, 100).ok).toBe(false);
  });
});
