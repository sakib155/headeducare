-- ─────────────────────────────────────────────────────────────────────────────
-- Head Educare — Authentication & User Management standard schema
-- Consolidated reference for phpMyAdmin. The app self-installs all of this
-- via public/api/migrate.php — run this script ONLY to reconcile a database
-- that has drifted (e.g. after manual phpMyAdmin edits).
-- Safe to re-run: every statement is guarded or idempotent where MySQL allows.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. users table — full standard shape
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(50) NOT NULL,
  email VARCHAR(190) DEFAULT NULL,
  full_name VARCHAR(100) DEFAULT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('super_admin','counselor','editor') NOT NULL DEFAULT 'counselor',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  session_version INT UNSIGNED NOT NULL DEFAULT 0,
  failed_login_attempts INT UNSIGNED NOT NULL DEFAULT 0,
  lockout_until DATETIME DEFAULT NULL,
  last_login_at DATETIME DEFAULT NULL,
  last_login_ip VARCHAR(45) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY username (username),
  UNIQUE KEY email_unique (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Column backfills for pre-existing installs (no-ops when present)
-- ALTER TABLE users ADD COLUMN email VARCHAR(190) NULL AFTER username;
-- ALTER TABLE users ADD UNIQUE KEY email_unique (email);
-- ALTER TABLE users ADD COLUMN full_name VARCHAR(100) NULL AFTER username;
-- ALTER TABLE users ADD COLUMN role ENUM('super_admin','counselor','editor') NOT NULL DEFAULT 'counselor';
-- ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;
-- ALTER TABLE users ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0;
-- ALTER TABLE users ADD COLUMN failed_login_attempts INT UNSIGNED NOT NULL DEFAULT 0;
-- ALTER TABLE users ADD COLUMN lockout_until DATETIME NULL;
-- ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL;
-- ALTER TABLE users ADD COLUMN last_login_ip VARCHAR(45) NULL;

-- 3. Repair rows with an empty role (legacy 'staff' enum truncation)
UPDATE users SET role = 'counselor' WHERE role = '' OR role IS NULL;
UPDATE users SET role = 'super_admin' WHERE id = 1;

-- 4. Seed the primary administrator email if missing
UPDATE users
  SET email = 'applications@headeducare.com'
  WHERE id = 1 AND (email IS NULL OR email = '');

-- 5. audit_log
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT NULL,
  username VARCHAR(50) NOT NULL DEFAULT '',
  action VARCHAR(64) NOT NULL,
  entity VARCHAR(64) NULL,
  entity_id INT NULL,
  detail JSON NULL,
  ip_hash CHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- (email column belongs to users; audit_log has no email — statement above is
--  intentionally without the KEY idx_email for audit_log.)

-- 6. password_resets
CREATE TABLE IF NOT EXISTS password_resets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(190) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_email (email),
  KEY idx_token (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. pending_email_changes (OTP-verified email changes)
CREATE TABLE IF NOT EXISTS pending_email_changes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  new_email VARCHAR(190) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY user_unique (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. rate_limits (matches the self-installed schema in rate_limit.php)
CREATE TABLE IF NOT EXISTS rate_limits (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  endpoint VARCHAR(64) NOT NULL,
  who CHAR(64) NOT NULL,
  window_start INT UNSIGNED NOT NULL,
  hits INT UNSIGNED NOT NULL DEFAULT 1,
  UNIQUE KEY uniq_window (endpoint, who, window_start),
  KEY idx_cleanup (window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. leads.version (optimistic locking)
-- ALTER TABLE leads ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 0;
