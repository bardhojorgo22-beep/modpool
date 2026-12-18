// Prints bench debug state over time for a page (headless). Usage: node scripts/probe.mjs <url> [seconds] [clickButtonName]
import { chromium } from 'playwright';
import fs from 'node:fs';
const root = `${process.env.HOME}/.cache/ms-playwright`;
const exe = process.env.CHROME_PATH || fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().map((d) => `${root}/${d}/chrome-linux64/chrome`).find((p) => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript(() => { window.__benchMaxDt = 0.4; });
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
const t0 = Date.now();
await p.goto(process.argv[2], { waitUntil: 'load' });
console.log('loaded in', Date.now() - t0, 'ms');
const secs = Number(process.argv[3] || 10);
for (let i = 0; i < secs; i++) {
  if (i === 2 && process.argv[4]) await p.getByRole('button', { name: process.argv[4] }).click();
  await new Promise((r) => setTimeout(r, 1000));
  console.log(i + 1, JSON.stringify(await p.evaluate(() => window.__bench?.debug())));
}
await b.close();
