// 0c: connect B -> C and open one direct channel. C auto-accepts and adds its
// own funding (auto_accept_channel_ckb_funding_amount), so both sides start with balance.
import { B, C, rpc, hex, ckb, SHANNONS, waitFor } from './fiber.mjs';

const C_ADDR = process.env.FNN_C_P2P; // /ip4/127.0.0.1/tcp/8248/p2p/<peer id>
const FUND_CKB = BigInt(process.env.FUND_CKB || '2000');
if (!C_ADDR) throw new Error('set FNN_C_P2P');

const ci = await rpc(C, 'node_info');
console.log('C pubkey', ci.pubkey, 'auto-accept funding', ckb(ci.auto_accept_channel_ckb_funding_amount), 'CKB');

await rpc(B, 'connect_peer', { address: C_ADDR });
await waitFor(async () => (await rpc(B, 'list_peers')).peers?.some((p) => p.pubkey === ci.pubkey), { label: 'peer' });
console.log('B connected to C');

const t0 = Date.now();
const { temporary_channel_id } = await rpc(B, 'open_channel', {
  pubkey: ci.pubkey,
  funding_amount: hex(FUND_CKB * SHANNONS),
  public: false,
});
console.log('open_channel temporary_channel_id', temporary_channel_id);

const { value: ch } = await waitFor(
  async () => {
    const { channels } = await rpc(B, 'list_channels', { pubkey: ci.pubkey });
    const c = channels.find((x) => /READY/i.test(x.state.state_name));
    if (!c) process.stdout.write(`  state: ${channels.map((x) => x.state.state_name).join(',') || '-'}\r`);
    return c;
  },
  { timeout: 15 * 60 * 1000, every: 3000, label: 'ChannelReady' },
);
console.log('\nChannelReady after', ((Date.now() - t0) / 1000).toFixed(1), 's');
console.log(JSON.stringify({
  channel_id: ch.channel_id,
  channel_outpoint: ch.channel_outpoint,
  funding_tx_hash: ch.channel_outpoint?.slice(0, 66),
  b_local_ckb: ckb(ch.local_balance),
  c_side_ckb: ckb(ch.remote_balance),
}, null, 2));
