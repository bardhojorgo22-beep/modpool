import type { ItemType } from './types';

const DAY = 86400_000, HOUR = 3600_000;

export interface SeedCampaign {
  id: string;
  title: string;
  creator: string;
  blurb: string;
  item: ItemType;
  goalCkb: number;
  deadlineIn: number;
  /** Demo mode only: simulated pledges already held when the page loads. */
  demoPledges: number[];
  release?: 'auto' | 'approval';
  approvalWindowSec?: number;
}

export const SEED: SeedCampaign[] = [
  { id: 'arc-9-blades', item: 'sword', title: 'ARC-9 Blade Pack: 10 new swords', creator: 'kira.forge',
    blurb: 'Ten energy-edged swords for the Neon Foundry mod, each with its own hilt, guard and charge animation. Models, textures and balance pass included.',
    goalCkb: 60, deadlineIn: 3 * DAY, demoPledges: [4, 2.5, 6, 3, 5] },
  { id: 'bastion-mk2', item: 'shield', title: 'Bastion MK-II shield set', creator: 'hexwright',
    blurb: 'A modular plated shield with a reactive core: six armor segments, a parry pulse and three faction trims for the Hexgrid arena mod. Backers approve the release: funds stay locked until a majority says ship it.',
    goalCkb: 40, deadlineIn: 2 * DAY + 5 * HOUR, demoPledges: [5, 3, 8, 2, 4, 6], release: 'approval', approvalWindowSec: 180 },
  { id: 'conduit-staff', item: 'staff', title: 'Conduit staff + 4 casting FX', creator: 'voltmage',
    blurb: 'A three-prong conduit staff with a floating core crystal, plus four new casting effects and sounds for the Static Rite mod.',
    goalCkb: 80, deadlineIn: 6 * DAY, demoPledges: [3, 2, 4] },
  { id: 'deepcore-pick', item: 'pickaxe', title: 'Deepcore pickaxe & mining rework', creator: 'ore.lab',
    blurb: 'A heavy-duty pickaxe with a glowing core, new ore-break particles and a reworked mining loop for the Subsurface survival mod.',
    goalCkb: 30, deadlineIn: 9 * HOUR, demoPledges: [] },
];

export const BACKER_NAMES = [
  'pixelwren', 'n0va', 'grimbyte', 'lumen.kai', 'stackrat', 'orbweaver', 'tidewalker', 'quietfox', 'rookhaven', 'vexel',
  'mossling', 'bytebard', 'cinderjay', 'halcyon', 'driftkey', 'wattson', 'ashpine', 'kestrel.gg', 'nullpoint', 'emberline',
];
export const randomBacker = () => BACKER_NAMES[Math.floor(Math.random() * BACKER_NAMES.length)];

/** Amounts for a "Fire pledges" burst. toGoal: count pledges that together just cover what's left. */
export function fireAmounts(count: number, remainingCkb: number, toGoal: boolean): number[] {
  if (!toGoal || remainingCkb <= 0) return Array.from({ length: count }, () => Math.round((0.5 + Math.random() * 2.5) * 10) / 10);
  const w = Array.from({ length: count }, () => 0.6 + Math.random() * 0.8);
  const sum = w.reduce((a, b) => a + b, 0);
  const out = w.map((x) => Math.max(0.5, Math.round((x / sum) * remainingCkb * 10) / 10));
  const total = out.reduce((a, b) => a + b, 0);
  if (total < remainingCkb) out[out.length - 1] = Math.round((out[out.length - 1] + remainingCkb - total + 0.1) * 10) / 10;
  return out;
}
