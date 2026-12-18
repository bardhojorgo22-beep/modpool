// Headless screenshots of the bench for the mid-point visual check.
// Usage: node scripts/shots.mjs [baseUrl] [outDir] [plan]
//   plan: home | campaign | refund | all  (default all)
import { chromium } from 'playwright';
import fs from 'node:fs';

const base = process.argv[2] || 'http://localhost:3100';
const out = process.argv[3] || 'docs/shots';
const plan = process.argv[4] || 'all';
fs.mkdirSync(out, { recursive: true });

// Use CHROME_PATH (or the newest cached Playwright Chromium) if the bundled revision isn't installed.
const cached = (() => {
  const root = `${process.env.HOME}/.cache/ms-playwright`;
  try {
    const dirs = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const d of dirs) { const p = `${root}/${d}/chrome-linux64/chrome`; if (fs.existsSync(p)) return p; }
  } catch {}
  return undefined;
})();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || cached,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => { window.__benchMaxDt = 0.4; });
const errors = [];
const snap = async (page, name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', `${out}/${name}.png`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(path) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${path}: console ${m.text()}`); });
  await page.goto(base + path, { waitUntil: 'load' });
  return page;
}

if (plan === 'home' || plan === 'all') {
  const p = await open('/');
  for (const t of [600, 1200, 2000, 4000, 5400, 7500]) { await wait(t - (p._t || 0)); p._t = t; await snap(p, `home-${String(t).padStart(5, '0')}ms`); }
  await p.close();
}

if (plan === 'campaign' || plan === 'all') {
  const p = await open('/c/arc-9-blades');
  await wait(3000);
  await snap(p, 'campaign-start');
  await p.getByRole('button', { name: 'Fire to goal' }).click();
  await wait(2500); await snap(p, 'campaign-filling');
  await wait(4500); await snap(p, 'campaign-goal');
  await wait(3500); await snap(p, 'campaign-showcase');
  await p.close();
  for (const [id, name] of [['bastion-mk2', 'shield'], ['conduit-staff', 'staff'], ['deepcore-pick', 'pickaxe']]) {
    const s = await open(`/c/${id}?stage`);
    await wait(2500); await snap(s, `stage-${name}-building`);
    await s.keyboard.press('f');
    await wait(9000); await snap(s, `stage-${name}-funded`);
    await s.close();
  }
}

if (plan === 'approval' || plan === 'all') {
  const p = await open('/c/bastion-mk2');
  await wait(2500);
  await p.keyboard.press('f');
  await wait(9000); await snap(p, 'approval-voting');
  await p.keyboard.press('a');
  await wait(2500); await snap(p, 'approval-sparks');
  await wait(5000); await snap(p, 'approval-funded');
  await p.close();
}

if (plan === 'refund' || plan === 'all') {
  const p = await open('/c/conduit-staff');
  await wait(3000);
  await p.getByRole('button', { name: 'End deadline' }).click();
  await wait(1200); await snap(p, 'refund-ejecting');
  await wait(3500); await snap(p, 'refund-done');
  await p.close();
}

await browser.close();
if (errors.length) { console.log('PAGE ERRORS:'); for (const e of [...new Set(errors)].slice(0, 12)) console.log(' ', e); }
