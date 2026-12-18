// LIVE end-to-end: drives the Modpool live server API (real fnn nodes), then checks
// the outcome independently against both nodes' RPC.
//   Campaign A: goal reached -> every pledge settled (Paid), creator receives the sum.
//   Campaign B: deadline missed -> every pledge cancelled, backer balance restored.
//   Campaign C: approval mode, funds stay held during the vote, majority -> settled.
//   Campaign D: approval mode, no majority before the window ends -> refunded.
// Usage: node scripts/live-e2e.mjs [baseUrl]   (live server must be running)
import fs from 'node:fs';
import { B, C, rpc, balances, ckb } from './gate/fiber.mjs';

const base = process.argv[2] || 'http://localhost:3200';
const log = (...a) => { const line = `${new Date().toISOString().slice(11, 23)} ${a.join(' ')}`; console.log(line); lines.push(line); };
const lines = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, body) {
  const r = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error}`);
  return j;
}

async function waitStatus(id, want, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    const s = await api(`/api/campaigns/${id}`);
    if (want.includes(s.campaign.status)) return { s, ms: Date.now() - t0 };
    if (Date.now() - t0 > timeoutMs) throw new Error(`timeout waiting for ${want} (now ${s.campaign.status})`);
    await sleep(100);
  }
}

// Wait until channel has no TLCs in flight so balance deltas are exact.
async function quiet() {
  for (let i = 0; i < 100; i++) { const b = await balances(); if (b.b_offered_tlc === 0n && b.b_received_tlc === 0n) return b; await sleep(100); }
  throw new Error('TLCs still in flight');
}

const status = await api('/api/status');
if (!status.ok) throw new Error('live server cannot reach nodes: ' + status.error);
log(`live server ${base} · fnn ${status.version} · channel ${status.channel.id.slice(0, 18)}…`);
const b0 = await quiet();
log(`before: B local ${ckb(b0.b_local)} CKB, C side ${ckb(b0.b_remote)} CKB`);

// ---------- A: goal reached ----------
const a = await api('/api/campaigns', { title: 'E2E settle: 3 pledges to goal', creator: 'e2e', item: 'sword', goalCkb: 6.5, deadline: Date.now() + 10 * 60_000 });
log(`A created ${a.id} goal 6.5 CKB`);
const aAmounts = [2, 2, 2.5];
const aT0 = Date.now();
for (const amt of aAmounts) {
  const t = Date.now();
  const r = await api(`/api/campaigns/${a.id}/pledges`, { amountCkb: amt, backer: 'e2e-backer', pay: true });
  log(`A pledge ${amt} CKB -> invoice issued + paid by node B in ${Date.now() - t} ms, hash ${r.pledge.paymentHash}`);
}
const aSettling = await waitStatus(a.id, ['settling', 'settled'], 20_000);
log(`A reached goal -> ${aSettling.s.campaign.status} (${Date.now() - aT0} ms after first pledge request)`);
const aDone = await waitStatus(a.id, ['settled'], 30_000);
log(`A settled: ${aDone.s.pledges.map((p) => p.status).join(',')} (${Date.now() - aT0} ms total)`);
const bA = await quiet();
const movedA = b0.b_local - bA.b_local;
log(`after A: B local ${ckb(bA.b_local)} CKB (moved ${ckb(movedA)} CKB to creator)`);

// ---------- B: deadline missed ----------
const bc = await api('/api/campaigns', { title: 'E2E refund: deadline missed', creator: 'e2e', item: 'shield', goalCkb: 50, deadline: Date.now() + 25_000 });
log(`B created ${bc.id} goal 50 CKB, deadline in 25 s`);
for (const amt of [1.5, 2]) {
  const r = await api(`/api/campaigns/${bc.id}/pledges`, { amountCkb: amt, backer: 'e2e-backer', pay: true });
  log(`B pledge ${amt} CKB hash ${r.pledge.paymentHash}`);
}
await sleep(800);
const bHeld = await balances();
log(`B pledges held: B offered_tlc ${ckb(bHeld.b_offered_tlc)} CKB locked in channel`);
const bRef = await waitStatus(bc.id, ['refunding', 'refunded'], 40_000);
log(`B deadline passed -> ${bRef.s.campaign.status}`);
const bDone = await waitStatus(bc.id, ['refunded'], 30_000);
log(`B refunded: ${bDone.s.pledges.map((p) => p.status).join(',')}`);
const bB = await quiet();
log(`after B: B local ${ckb(bB.b_local)} CKB (change during B: ${ckb(bA.b_local - bB.b_local)} CKB)`);

// ---------- C: approval mode, majority approves ----------
const cc = await api('/api/campaigns', { title: 'E2E approval: majority releases', creator: 'e2e', item: 'staff', goalCkb: 3, deadline: Date.now() + 10 * 60_000, release: 'approval', approvalWindowSec: 120 });
log(`C created ${cc.id} goal 3 CKB, release=approval`);
const cIds = [];
for (const amt of [1, 1, 1]) { const r = await api(`/api/campaigns/${cc.id}/pledges`, { amountCkb: amt, backer: 'e2e-backer', pay: true }); cIds.push(r.pledge); }
const cVote = await waitStatus(cc.id, ['approving'], 20_000);
await sleep(1500); // the engine must NOT settle while backers vote
const cHeldOnNode = [];
for (const p of cIds) cHeldOnNode.push((await rpc(C, 'get_invoice', { payment_hash: p.paymentHash })).status);
log(`C goal held -> ${cVote.s.campaign.status}; after 1.5 s invoices on node C: ${cHeldOnNode.join(',')} (expect all Received)`);
await api(`/api/campaigns/${cc.id}/approve`, { pledgeId: cIds[0].id });
await sleep(800);
const cOne = await api(`/api/campaigns/${cc.id}`);
log(`C 1 of 3 approved (33%) -> ${cOne.campaign.status}`);
await api(`/api/campaigns/${cc.id}/approve`, { pledgeId: cIds[1].id });
const cDone = await waitStatus(cc.id, ['settled'], 30_000);
log(`C 2 of 3 approved (67%) -> settled: ${cDone.s.pledges.map((p) => p.status).join(',')}`);
const bC = await quiet();

// ---------- D: approval mode, no majority before the window ends ----------
const dc = await api('/api/campaigns', { title: 'E2E approval: vote lapses', creator: 'e2e', item: 'pickaxe', goalCkb: 2, deadline: Date.now() + 10 * 60_000, release: 'approval', approvalWindowSec: 20 });
log(`D created ${dc.id} goal 2 CKB, release=approval, window 20 s`);
const dIds = [];
for (const amt of [1, 1]) { const r = await api(`/api/campaigns/${dc.id}/pledges`, { amountCkb: amt, backer: 'e2e-backer', pay: true }); dIds.push(r.pledge); }
await waitStatus(dc.id, ['approving'], 20_000);
await api(`/api/campaigns/${dc.id}/approve`, { pledgeId: dIds[0].id });
log('D 1 of 2 approved (exactly 50%, not a majority); waiting for the window to close');
const dDone = await waitStatus(dc.id, ['refunded'], 60_000);
log(`D window closed -> refunded: ${dDone.s.pledges.map((p) => p.status).join(',')}`);
const bD = await quiet();
log(`after C+D: B local ${ckb(bD.b_local)} CKB (C moved ${ckb(bB.b_local - bC.b_local)} CKB, D changed ${ckb(bC.b_local - bD.b_local)} CKB)`);

// ---------- independent verification against the nodes ----------
const check = [];
for (const p of aDone.s.pledges) {
  const inv = (await rpc(C, 'get_invoice', { payment_hash: p.paymentHash })).status;
  const pay = (await rpc(B, 'get_payment', { payment_hash: p.paymentHash })).status;
  check.push({ campaign: 'A', hash: p.paymentHash, amount: p.amount / 1e8, invoice_on_C: inv, payment_on_B: pay, ok: inv === 'Paid' && pay === 'Success' });
}
for (const p of bDone.s.pledges) {
  const inv = (await rpc(C, 'get_invoice', { payment_hash: p.paymentHash })).status;
  const pay = (await rpc(B, 'get_payment', { payment_hash: p.paymentHash })).status;
  check.push({ campaign: 'B', hash: p.paymentHash, amount: p.amount / 1e8, invoice_on_C: inv, payment_on_B: pay, ok: inv === 'Cancelled' && pay === 'Failed' });
}
for (const [tag, snap, want, wantPay] of [['C', cDone.s, 'Paid', 'Success'], ['D', dDone.s, 'Cancelled', 'Failed']]) {
  for (const p of snap.pledges) {
    const inv = (await rpc(C, 'get_invoice', { payment_hash: p.paymentHash })).status;
    const pay = (await rpc(B, 'get_payment', { payment_hash: p.paymentHash })).status;
    check.push({ campaign: tag, hash: p.paymentHash, amount: p.amount / 1e8, invoice_on_C: inv, payment_on_B: pay, ok: inv === want && pay === wantPay });
  }
}
for (const c of check) log(`verify ${c.campaign} ${c.hash.slice(0, 14)}… ${c.amount} CKB: C=${c.invoice_on_C} B=${c.payment_on_B} ${c.ok ? 'OK' : 'MISMATCH'}`);
const passA = movedA === 650_000_000n && check.filter((c) => c.campaign === 'A').every((c) => c.ok);
const passB = bA.b_local === bB.b_local && check.filter((c) => c.campaign === 'B').every((c) => c.ok);
log(`RESULT A (goal reached, all settled, creator +6.5 CKB): ${passA ? 'PASS' : 'FAIL'}`);
log(`RESULT B (deadline missed, all refunded, backer balance unchanged): ${passB ? 'PASS' : 'FAIL'}`);
const passC = cHeldOnNode.every((s) => s === 'Received') && bB.b_local - bC.b_local === 300_000_000n && check.filter((c) => c.campaign === 'C').every((c) => c.ok);
const passD = bC.b_local === bD.b_local && check.filter((c) => c.campaign === 'D').every((c) => c.ok);
log(`RESULT C (approval: held during vote, majority -> all settled, creator +3 CKB): ${passC ? 'PASS' : 'FAIL'}`);
log(`RESULT D (approval: 50% is not a majority, window ends -> all refunded): ${passD ? 'PASS' : 'FAIL'}`);

fs.mkdirSync('evidence', { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
fs.writeFileSync(`evidence/live-e2e-${stamp}.log`, lines.join('\n') + '\n');
fs.writeFileSync(`evidence/live-e2e-${stamp}.json`, JSON.stringify({ passA, passB, passC, passD, campaigns: [a.id, bc.id, cc.id, dc.id], check }, null, 2));
console.log(`saved evidence/live-e2e-${stamp}.{log,json}`);
process.exit(passA && passB && passC && passD ? 0 : 1);
