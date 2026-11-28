import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type DB = DatabaseSync;

let singletonDb: DB | null = null;
let activeDbPath = '';

export function createDatabase(dbPath?: string): DB {
  const defaultDir = process.env.VERCEL ? os.tmpdir() : path.resolve(process.cwd(), 'data');
  const targetPath =
    dbPath ||
    process.env.BIZNESHUB_DB_PATH ||
    process.env.SAVDOOS_DB_PATH ||
    path.join(defaultDir, 'bizneshub.db');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  activeDbPath = targetPath;
  const db = new DatabaseSync(targetPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
  `);
  initSchema(db);
  return db;
}

export function getDb(): DB {
  if (!singletonDb) {
    singletonDb = createDatabase();
  }
  return singletonDb;
}

export function getActiveDbPath(): string {
  return activeDbPath;
}

export function withTransaction<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function initSchema(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      platform_name TEXT NOT NULL DEFAULT 'BiznesHub',
      platform_logo_url TEXT DEFAULT '',
      maintenance_mode INTEGER NOT NULL DEFAULT 0 CHECK (maintenance_mode IN (0, 1)),
      maintenance_message TEXT NOT NULL DEFAULT 'Platformada texnik yangilanish ishlari olib borilmoqda.',
      registration_enabled INTEGER NOT NULL DEFAULT 1 CHECK (registration_enabled IN (0, 1)),
      default_trial_days INTEGER NOT NULL DEFAULT 14 CHECK (default_trial_days >= 0 AND default_trial_days <= 90),
      grace_period_days INTEGER NOT NULL DEFAULT 5 CHECK (grace_period_days >= 0 AND grace_period_days <= 30),
      auto_suspend_overdue INTEGER NOT NULL DEFAULT 1 CHECK (auto_suspend_overdue IN (0, 1)),
      default_currency TEXT NOT NULL DEFAULT 'UZS',
      default_language TEXT NOT NULL DEFAULT 'uz' CHECK (default_language IN ('uz', 'ru', 'en')),
      support_email TEXT NOT NULL DEFAULT 'support@bizneshub.uz',
      notify_on_new_registration INTEGER NOT NULL DEFAULT 1 CHECK (notify_on_new_registration IN (0, 1)),
      notify_on_payment_failed INTEGER NOT NULL DEFAULT 1 CHECK (notify_on_payment_failed IN (0, 1)),
      notify_on_expiring_sub INTEGER NOT NULL DEFAULT 1 CHECK (notify_on_expiring_sub IN (0, 1)),
      session_timeout_hours INTEGER NOT NULL DEFAULT 24 CHECK (session_timeout_hours >= 1 AND session_timeout_hours <= 720),
      max_failed_logins INTEGER NOT NULL DEFAULT 5 CHECK (max_failed_logins >= 3 AND max_failed_logins <= 20),
      require_strong_password INTEGER NOT NULL DEFAULT 1 CHECK (require_strong_password IN (0, 1)),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT,
      admin_role TEXT NOT NULL DEFAULT 'operations_admin' CHECK (admin_role IN ('platform_owner', 'billing_admin', 'operations_admin', 'support_admin')),
      permissions_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
      failed_login_count INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      admin_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      email TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'locked', 'password_reset')),
      ip_address TEXT,
      user_agent TEXT,
      failure_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      monthly_price_uzs INTEGER NOT NULL CHECK (monthly_price_uzs >= 0),
      annual_price_uzs INTEGER NOT NULL CHECK (annual_price_uzs >= 0),
      duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days >= 1 AND duration_days <= 3650),
      max_branches INTEGER NOT NULL DEFAULT 1 CHECK (max_branches >= 1),
      max_employees INTEGER NOT NULL DEFAULT 5 CHECK (max_employees >= 1),
      max_products INTEGER NOT NULL DEFAULT 1000 CHECK (max_products >= 1),
      features_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS businesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      owner_phone TEXT,
      business_type TEXT NOT NULL DEFAULT 'retail',
      city TEXT NOT NULL DEFAULT 'Toshkent',
      address TEXT,
      inn TEXT,
      status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'active', 'suspended', 'rejected')),
      blocked_reason TEXT,
      blocked_at TEXT,
      approved_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      approved_at TEXT,
      users_count INTEGER NOT NULL DEFAULT 1 CHECK (users_count >= 0),
      branches_count INTEGER NOT NULL DEFAULT 1 CHECK (branches_count >= 0),
      monthly_gmv_uzs INTEGER NOT NULL DEFAULT 0 CHECK (monthly_gmv_uzs >= 0),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES subscription_plans(id),
      billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual', 'custom')),
      custom_price_uzs INTEGER CHECK (custom_price_uzs IS NULL OR custom_price_uzs >= 0),
      custom_max_branches INTEGER CHECK (custom_max_branches IS NULL OR custom_max_branches >= 1),
      custom_max_employees INTEGER CHECK (custom_max_employees IS NULL OR custom_max_employees >= 1),
      custom_max_products INTEGER CHECK (custom_max_products IS NULL OR custom_max_products >= 1),
      status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'expiring_soon', 'expired', 'cancelled')),
      auto_renew INTEGER NOT NULL DEFAULT 1 CHECK (auto_renew IN (0, 1)),
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      trial_ends_at TEXT,
      current_period_end TEXT NOT NULL,
      cancelled_at TEXT,
      cancel_reason TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subscription_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      subscription_id INTEGER NOT NULL REFERENCES business_subscriptions(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL,
      amount_uzs INTEGER NOT NULL CHECK (amount_uzs >= 0),
      provider TEXT NOT NULL CHECK (provider IN ('click', 'payme', 'uzum', 'bank_transfer', 'manual_admin')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'successful', 'failed', 'refunded')),
      provider_tx_id TEXT,
      refunded_amount_uzs INTEGER NOT NULL DEFAULT 0 CHECK (refunded_amount_uzs >= 0),
      refund_reason TEXT,
      refunded_at TEXT,
      paid_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('system', 'security', 'error', 'billing')),
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error', 'critical')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      actor_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
      ip_address TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      admin_email TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error')),
      entity_type TEXT,
      entity_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses(status);
    CREATE INDEX IF NOT EXISTS idx_businesses_created ON businesses(created_at);
    CREATE INDEX IF NOT EXISTS idx_biz_subs_status_end ON business_subscriptions(status, current_period_end);
    CREATE INDEX IF NOT EXISTS idx_payments_status_created ON subscription_payments(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_payments_business ON subscription_payments(business_id);
    CREATE INDEX IF NOT EXISTS idx_system_logs_cat_created ON system_logs(category, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON admin_audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_login_history_created ON admin_login_history(created_at);
  `);
}
