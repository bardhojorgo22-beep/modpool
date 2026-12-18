// Live-mode persistence. Server only. Preimages are stored here: the server is the
// trusted party that settles or cancels (see README, trust assumption).
import type Database from 'better-sqlite3';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Campaign, Pledge } from '../types';
import type { Store } from './store';

const SQLITE_PKG = 'better-sqlite3';

export class SqliteStore implements Store {
  private db: Database.Database;

  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Loaded at runtime, not bundled: better-sqlite3 is an optional native dep that demo
    // deploys (e.g. Vercel) may not have installed. Only live mode ever opens a database.
    const BetterSqlite3: typeof Database = createRequire(import.meta.url)(/* turbopackIgnore: true */ /* webpackIgnore: true */ SQLITE_PKG);
    this.db = new BetterSqlite3(file);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, creator TEXT NOT NULL, blurb TEXT NOT NULL,
        item TEXT NOT NULL, goal INTEGER NOT NULL, deadline INTEGER NOT NULL, created_at INTEGER NOT NULL,
        status TEXT NOT NULL, goal_reached_at INTEGER, closed_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS pledges (
        id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), backer TEXT NOT NULL,
        amount INTEGER NOT NULL, payment_hash TEXT NOT NULL UNIQUE, preimage TEXT NOT NULL, invoice TEXT NOT NULL,
        status TEXT NOT NULL, intent TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
        created_at INTEGER NOT NULL, received_at INTEGER, final_at INTEGER, updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS pledges_campaign ON pledges(campaign_id, created_at);
    `);
    // Additive migrations (approval-mode release).
    const cols = (t: string) => new Set(this.db.prepare(`PRAGMA table_info(${t})`).all().map((r: any) => r.name));
    const cc = cols('campaigns');
    if (!cc.has('release')) this.db.exec(`ALTER TABLE campaigns ADD COLUMN release TEXT NOT NULL DEFAULT 'auto'`);
    if (!cc.has('approval_window_ms')) this.db.exec('ALTER TABLE campaigns ADD COLUMN approval_window_ms INTEGER');
    if (!cc.has('approve_by')) this.db.exec('ALTER TABLE campaigns ADD COLUMN approve_by INTEGER');
    if (!cols('pledges').has('approved')) this.db.exec('ALTER TABLE pledges ADD COLUMN approved INTEGER NOT NULL DEFAULT 0');
  }

  private toCampaign = (r: any): Campaign => ({
    id: r.id, title: r.title, creator: r.creator, blurb: r.blurb, item: r.item, goal: r.goal, deadline: r.deadline,
    createdAt: r.created_at, status: r.status, goalReachedAt: r.goal_reached_at ?? undefined, closedAt: r.closed_at ?? undefined,
    release: r.release ?? 'auto', approvalWindowMs: r.approval_window_ms ?? undefined, approveBy: r.approve_by ?? undefined,
  });
  private toPledge = (r: any): Pledge => ({
    id: r.id, campaignId: r.campaign_id, backer: r.backer, amount: r.amount, paymentHash: r.payment_hash, preimage: r.preimage,
    invoice: r.invoice, status: r.status, intent: r.intent, approved: !!r.approved, attempts: r.attempts, lastError: r.last_error ?? undefined,
    createdAt: r.created_at, receivedAt: r.received_at ?? undefined, finalAt: r.final_at ?? undefined, updatedAt: r.updated_at,
  });

  listCampaigns() {
    return this.db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC').all().map(this.toCampaign);
  }
  getCampaign(id: string) {
    const r = this.db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id);
    return r ? this.toCampaign(r) : undefined;
  }
  putCampaign(c: Campaign) {
    this.db.prepare(`INSERT INTO campaigns (id,title,creator,blurb,item,goal,deadline,created_at,status,goal_reached_at,closed_at,release,approval_window_ms,approve_by)
      VALUES (@id,@title,@creator,@blurb,@item,@goal,@deadline,@createdAt,@status,@goalReachedAt,@closedAt,@release,@approvalWindowMs,@approveBy)
      ON CONFLICT(id) DO UPDATE SET title=@title, creator=@creator, blurb=@blurb, item=@item, goal=@goal, deadline=@deadline,
        status=@status, goal_reached_at=@goalReachedAt, closed_at=@closedAt, release=@release, approval_window_ms=@approvalWindowMs, approve_by=@approveBy`)
      .run({ goalReachedAt: null, closedAt: null, approvalWindowMs: null, approveBy: null, ...c, release: c.release ?? 'auto' });
  }
  listPledges(campaignId: string) {
    return this.db.prepare('SELECT * FROM pledges WHERE campaign_id = ? ORDER BY created_at').all(campaignId).map(this.toPledge);
  }
  getPledge(id: string) {
    const r = this.db.prepare('SELECT * FROM pledges WHERE id = ?').get(id);
    return r ? this.toPledge(r) : undefined;
  }
  putPledge(p: Pledge) {
    this.db.prepare(`INSERT INTO pledges (id,campaign_id,backer,amount,payment_hash,preimage,invoice,status,intent,approved,attempts,last_error,created_at,received_at,final_at,updated_at)
      VALUES (@id,@campaignId,@backer,@amount,@paymentHash,@preimage,@invoice,@status,@intent,@approved,@attempts,@lastError,@createdAt,@receivedAt,@finalAt,@updatedAt)
      ON CONFLICT(id) DO UPDATE SET status=@status, intent=@intent, approved=@approved, attempts=@attempts, last_error=@lastError,
        received_at=@receivedAt, final_at=@finalAt, updated_at=@updatedAt`).run({ lastError: null, receivedAt: null, finalAt: null, ...p, approved: p.approved ? 1 : 0 });
  }
  activeCampaignIds() {
    return this.db.prepare(`SELECT id FROM campaigns WHERE status IN ('funding','approving','settling','refunding')
      UNION SELECT DISTINCT campaign_id FROM pledges WHERE status IN ('open','received')`).all().map((r: any) => r.id);
  }
}
