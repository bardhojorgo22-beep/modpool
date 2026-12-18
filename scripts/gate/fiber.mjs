// Minimal Fiber (fnn v0.10.1) JSON-RPC client used by the Stage 0 gate tests.
// Node B (backer) and node C (creator) run locally; ports come from env.
import { createHash, randomBytes } from 'node:crypto';

export const B = process.env.FNN_B_RPC || 'http://127.0.0.1:8237';
export const C = process.env.FNN_C_RPC || 'http://127.0.0.1:8247';

let id = 0;
export async function rpc(url, method, params = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: ++id, jsonrpc: '2.0', method, params: [params] }),
  });
  const body = await res.json();
  if (body.error) {
    const e = new Error(`${method}: ${body.error.message}${body.error.data ? ' ' + JSON.stringify(body.error.data) : ''}`);
    e.rpcError = body.error;
    throw e;
  }
  return body.result;
}

export const hex = (n) => '0x' + BigInt(n).toString(16);
export const big = (h) => BigInt(h);
export const ckb = (shannons) => Number(BigInt(shannons)) / 1e8;
export const SHANNONS = 100_000_000n;

export function newSecret() {
  const pre = randomBytes(32);
  const hash = createHash('sha256').update(pre).digest();
  return { preimage: '0x' + pre.toString('hex'), paymentHash: '0x' + hash.toString('hex') };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(fn, { timeout = 30000, every = 100, label = 'condition' } = {}) {
  const t0 = performance.now();
  for (;;) {
    const v = await fn();
    if (v) return { value: v, ms: performance.now() - t0 };
    if (performance.now() - t0 > timeout) throw new Error(`timeout waiting for ${label}`);
    await sleep(every);
  }
}

export async function invoiceStatus(url, paymentHash) {
  return (await rpc(url, 'get_invoice', { payment_hash: paymentHash })).status;
}

export async function channelBetween(url, peerPubkey) {
  const { channels } = await rpc(url, 'list_channels', { pubkey: peerPubkey });
  return channels.find((c) => c.state?.state_name === 'ChannelReady' || c.state?.state_name === 'CHANNEL_READY') || channels[0];
}

export async function balances() {
  const [bi, ci] = await Promise.all([rpc(B, 'node_info'), rpc(C, 'node_info')]);
  const ch = await channelBetween(B, ci.pubkey);
  return {
    channel_id: ch?.channel_id,
    b_local: ch ? big(ch.local_balance) : 0n,
    b_remote: ch ? big(ch.remote_balance) : 0n,
    b_offered_tlc: ch ? big(ch.offered_tlc_balance) : 0n,
    b_received_tlc: ch ? big(ch.received_tlc_balance) : 0n,
    bPub: bi.pubkey,
    cPub: ci.pubkey,
  };
}

export const fmtBal = (b) =>
  `B local=${ckb(b.b_local)} CKB, B remote(C)=${ckb(b.b_remote)} CKB, B offered_tlc=${ckb(b.b_offered_tlc)} CKB`;
