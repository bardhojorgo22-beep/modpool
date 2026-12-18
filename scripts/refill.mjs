// Move liquidity back from creator C to backer B over the direct channel (explicit route).
// Usage: node scripts/refill.mjs <ckb>
import { B, C, rpc, hex, ckb, balances, waitFor } from './gate/fiber.mjs';

const amount = BigInt(Math.round(Number(process.argv[2] || 50) * 1e8));
const bi = await rpc(B, 'node_info');
const before = await balances();
const inv = await rpc(B, 'new_invoice', { amount: hex(amount), currency: 'Fibt', description: 'modpool refill', expiry: hex(600) });
const parsed = (await rpc(C, 'parse_invoice', { invoice: inv.invoice_address })).invoice;
const fe = parsed.data.attrs.find((a) => a.final_htlc_minimum_expiry_delta)?.final_htlc_minimum_expiry_delta;
const outpoint = (await rpc(C, 'list_channels', { pubkey: bi.pubkey })).channels.find((c) => /READY/i.test(c.state.state_name)).channel_outpoint;
const { router_hops } = await rpc(C, 'build_router', { hops_info: [{ pubkey: bi.pubkey, channel_outpoint: outpoint }], amount: parsed.amount, final_tlc_expiry_delta: fe });
const p = await rpc(C, 'send_payment_with_router', { router: router_hops, invoice: inv.invoice_address, payment_hash: parsed.data.payment_hash });
await waitFor(async () => (await rpc(C, 'get_payment', { payment_hash: p.payment_hash })).status === 'Success', { label: 'refill Success' });
await waitFor(async () => (await balances()).b_received_tlc === 0n, { label: 'settle' });
const after = await balances();
console.log(`refill ${ckb(amount)} CKB C->B: B local ${ckb(before.b_local)} -> ${ckb(after.b_local)} CKB (payment ${p.payment_hash})`);
