// Stage 0 gate: hold invoices on two local fnn v0.10.1 nodes (testnet channel).
// Usage: node gate.mjs <rebalance|a|b|c|latency|all>
import { B, C, rpc, hex, ckb, big, SHANNONS, newSecret, waitFor, invoiceStatus, balances, fmtBal, sleep } from './fiber.mjs';

const CUR = 'Fibt';
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const results = {};

async function holdInvoice(amountCkb, description) {
  const s = newSecret();
  const t0 = performance.now();
  const r = await rpc(C, 'new_invoice', {
    amount: hex(BigInt(Math.round(amountCkb * 1e8))),
    currency: CUR,
    description,
    payment_hash: s.paymentHash,
    hash_algorithm: 'sha256',
    expiry: hex(3600),
  });
  return { ...s, invoice: r.invoice_address, createMs: performance.now() - t0 };
}

// ROUTE=auto uses fnn pathfinding (send_payment). Default: explicit one-hop route over
// the direct B->C channel (build_router + send_payment_with_router). See EVIDENCE.md:
// after hundreds of cancelled payments, pathfinding refused amounts >= ~0.1 CKB.
let ctx;
async function routeCtx() {
  if (ctx) return ctx;
  const ci = await rpc(C, 'node_info');
  const ch = (await rpc(B, 'list_channels', { pubkey: ci.pubkey })).channels.find((c) => /READY/i.test(c.state.state_name));
  return (ctx = { cPub: ci.pubkey, outpoint: ch.channel_outpoint });
}
async function sendOver(inv) {
  if (process.env.ROUTE === 'auto') return rpc(B, 'send_payment', { invoice: inv.invoice });
  const { cPub, outpoint } = await routeCtx();
  const parsed = (await rpc(B, 'parse_invoice', { invoice: inv.invoice })).invoice;
  const amount = parsed.amount;
  const fe = parsed.data.attrs.find((a) => a.final_htlc_minimum_expiry_delta)?.final_htlc_minimum_expiry_delta;
  const { router_hops } = await rpc(B, 'build_router', { hops_info: [{ pubkey: cPub, channel_outpoint: outpoint }], amount, final_tlc_expiry_delta: fe });
  return rpc(B, 'send_payment_with_router', { router: router_hops, invoice: inv.invoice, payment_hash: inv.paymentHash });
}

async function pay(inv) {
  const t0 = performance.now();
  const p = await sendOver(inv);
  const { ms } = await waitFor(async () => (await invoiceStatus(C, inv.paymentHash)) === 'Received', { label: 'Received', every: 25 });
  return { payment: p, sendMs: performance.now() - t0, receivedMs: ms };
}

async function paymentStatus(hash) {
  return (await rpc(B, 'get_payment', { payment_hash: hash })).status;
}

async function settle(inv) {
  const t0 = performance.now();
  await rpc(C, 'settle_invoice', { payment_hash: inv.paymentHash, payment_preimage: inv.preimage });
  const { ms } = await waitFor(async () => (await paymentStatus(inv.paymentHash)) === 'Success', { label: 'payer Success', every: 25 });
  const payerMs = performance.now() - t0;
  await waitFor(async () => (await invoiceStatus(C, inv.paymentHash)) === 'Paid', { label: 'invoice Paid', every: 25 });
  return { rpcAndConfirmMs: payerMs, bothSidesMs: performance.now() - t0, waitMs: ms };
}

async function cancel(inv) {
  const t0 = performance.now();
  const r = await rpc(C, 'cancel_invoice', { payment_hash: inv.paymentHash });
  const { ms } = await waitFor(async () => (await paymentStatus(inv.paymentHash)) === 'Failed', { label: 'payer Failed', every: 25 });
  return { status: r.status, rpcAndConfirmMs: performance.now() - t0, waitMs: ms };
}

// Channel balances only reflect a resolved TLC once the commitment round finishes.
async function quietBalances() {
  return (await waitFor(async () => { const b = await balances(); return b.b_offered_tlc === 0n && b.b_received_tlc === 0n && b; }, { label: 'no TLCs in flight', every: 50 })).value;
}

const short = (h) => h.slice(0, 18) + '…';

async function rebalance() {
  const b0 = await quietBalances();
  log('before', fmtBal(b0));
  const r = await rpc(C, 'new_invoice', { amount: hex(500n * SHANNONS), currency: CUR, description: 'rebalance', expiry: hex(3600) });
  const p = await rpc(B, 'send_payment', { invoice: r.invoice_address });
  await waitFor(async () => (await paymentStatus(p.payment_hash)) === 'Success', { label: 'Success' });
  const b1 = await balances();
  log('rebalance payment', p.payment_hash, 'Success');
  log('after ', fmtBal(b1));
}

async function testA() {
  log('=== TEST A: hold -> Received -> settle');
  const b0 = await quietBalances();
  const inv = await holdInvoice(1, 'gate-a');
  log('invoice', short(inv.paymentHash), 'status', await invoiceStatus(C, inv.paymentHash));
  const p = await pay(inv);
  log('B paid; C status Received after', p.receivedMs.toFixed(0), 'ms; payer status', await paymentStatus(inv.paymentHash));
  const bHeld = await balances();
  log('while held:', fmtBal(bHeld));
  const s = await settle(inv);
  const st = await invoiceStatus(C, inv.paymentHash);
  log('payer Success', s.rpcAndConfirmMs.toFixed(0), 'ms after settle_invoice; invoice Paid on C after', s.bothSidesMs.toFixed(0), 'ms');
  const b1 = await quietBalances();
  log('settled; C status', st, 'payer Success after', s.rpcAndConfirmMs.toFixed(0), 'ms');
  log('after:', fmtBal(b1));
  const moved = b0.b_local - b1.b_local;
  const pass = st === 'Paid' && moved === 1n * SHANNONS;
  log('B local moved by', ckb(moved), 'CKB ->', pass ? 'PASS' : 'FAIL');
  results.a = { pass, paymentHash: inv.paymentHash, received_ms: p.receivedMs, settle_ms: s.rpcAndConfirmMs, final: st };
}

async function testB() {
  log('=== TEST B: hold -> Received -> cancel_invoice');
  const b0 = await quietBalances();
  const inv = await holdInvoice(1, 'gate-b');
  const p = await pay(inv);
  log('B paid; C status Received after', p.receivedMs.toFixed(0), 'ms');
  const bHeld = await balances();
  log('while held:', fmtBal(bHeld));
  let c, cancelErr;
  try {
    c = await cancel(inv);
  } catch (e) {
    cancelErr = e.message;
  }
  if (c) {
    const b1 = await quietBalances();
    const st = await invoiceStatus(C, inv.paymentHash);
    log('cancel returned', c.status, '; C status', st, '; payer Failed after', c.rpcAndConfirmMs.toFixed(0), 'ms');
    log('after:', fmtBal(b1));
    const pass = st === 'Cancelled' && b1.b_local === b0.b_local && b1.b_offered_tlc === 0n;
    log('B local restored exactly:', b1.b_local === b0.b_local, '->', pass ? 'PASS' : 'FAIL');
    results.b = { pass, mode: 'cancel_invoice after Received', paymentHash: inv.paymentHash, cancel_ms: c.rpcAndConfirmMs, final: st };
  } else {
    log('cancel_invoice FAILED after Received:', cancelErr);
    results.b = { pass: false, mode: 'cancel failed', error: cancelErr, paymentHash: inv.paymentHash };
  }
}

async function testC() {
  log('=== TEST C: 3 hold invoices per campaign, mixed / all-settle / all-cancel');
  const runs = { mixed: ['settle', 'settle', 'cancel'], allSettled: ['settle', 'settle', 'settle'], allCancelled: ['cancel', 'cancel', 'cancel'] };
  const out = {};
  for (const [name, plan] of Object.entries(runs)) {
    const b0 = await quietBalances();
    const invs = await Promise.all(plan.map((_, i) => holdInvoice(1 + i, `gate-c-${name}-${i}`)));
    for (const inv of invs) await pay(inv);
    const statuses0 = await Promise.all(invs.map((i) => invoiceStatus(C, i.paymentHash)));
    log(name, 'all paid, statuses:', statuses0.join(','));
    await Promise.all(invs.map((inv, i) => (plan[i] === 'settle' ? settle(inv) : cancel(inv))));
    const b1 = await quietBalances();
    const statuses = await Promise.all(invs.map((i) => invoiceStatus(C, i.paymentHash)));
    const expectMoved = plan.reduce((s, a, i) => s + (a === 'settle' ? BigInt(1 + i) * SHANNONS : 0n), 0n);
    const moved = b0.b_local - b1.b_local;
    const expectStatus = plan.map((a) => (a === 'settle' ? 'Paid' : 'Cancelled'));
    const pass = moved === expectMoved && statuses.every((s, i) => s === expectStatus[i]) && b1.b_offered_tlc === 0n;
    log(name, 'final:', statuses.join(','), '| moved', ckb(moved), 'CKB, expected', ckb(expectMoved), '->', pass ? 'PASS' : 'FAIL');
    out[name] = { pass, statuses, moved_ckb: ckb(moved), expected_ckb: ckb(expectMoved), hashes: invs.map((i) => i.paymentHash) };
  }
  results.c = { pass: Object.values(out).every((r) => r.pass), runs: out };
}

async function latency() {
  log('=== LATENCY: N sequential pledges + throughput burst');
  const N = Number(process.env.N || 10);
  const rows = [];
  for (let i = 0; i < N; i++) {
    const inv = await holdInvoice(0.1, `lat-${i}`);
    const p = await pay(inv);
    const r = i % 2 ? await cancel(inv) : await settle(inv);
    rows.push({ create: inv.createMs, hold: p.sendMs, finish: r.rpcAndConfirmMs, kind: i % 2 ? 'cancel' : 'settle' });
  }
  const stat = (xs) => { const s = [...xs].sort((a, b) => a - b); return { min: s[0], p50: s[Math.floor(s.length / 2)], max: s.at(-1) }; };
  const f = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
  const L = {
    create_invoice_ms: f(stat(rows.map((r) => r.create))),
    pay_to_Received_ms: f(stat(rows.map((r) => r.hold))),
    settle_to_payer_Success_ms: f(stat(rows.filter((r) => r.kind === 'settle').map((r) => r.finish))),
    cancel_to_payer_Failed_ms: f(stat(rows.filter((r) => r.kind === 'cancel').map((r) => r.finish))),
  };
  log(JSON.stringify(L));
  // Throughput: K pledges fired concurrently, measured until all are Received.
  const K = Number(process.env.K || 20);
  const invs = await Promise.all(Array.from({ length: K }, (_, i) => holdInvoice(0.1, `burst-${i}`)));
  const t0 = performance.now();
  const settled = await Promise.allSettled(invs.map((inv) => pay(inv)));
  const ms = performance.now() - t0;
  const ok = settled.filter((s) => s.status === 'fulfilled').length;
  log(`burst: ${ok}/${K} held in ${ms.toFixed(0)} ms -> ${(ok / (ms / 60000)).toFixed(0)} pledges/min (held, concurrent)`);
  const t1 = performance.now();
  const cr = await Promise.allSettled(invs.map((inv) => cancel(inv)));
  const cerr = cr.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
  log(`burst cancel-all: ${K - cerr.length}/${K} confirmed in ${(performance.now() - t1).toFixed(0)} ms`, cerr.length ? 'errors: ' + [...new Set(cerr)].slice(0, 3).join(' | ') : '');
  const bEnd = await quietBalances();
  log('after burst:', fmtBal(bEnd));
  results.latency = { ...L, burst: { K, held: ok, ms: Math.round(ms), per_min: Math.round(ok / (ms / 60000)) }, failures: settled.filter((s) => s.status === 'rejected').map((s) => s.reason.message).slice(0, 3) };
}

const cmd = process.argv[2] || 'all';
const steps = { rebalance, a: testA, b: testB, c: testC, latency };
for (const k of cmd === 'all' ? ['a', 'b', 'c', 'latency'] : [cmd]) await steps[k]();
console.log('RESULTS', JSON.stringify(results));
