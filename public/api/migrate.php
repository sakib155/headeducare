<?php
// ─────────────────────────────────────────────────────────────────────────────
// Self-installing multi-user schema (mirrors the rate_limits self-install
// pattern). Cheap guarded SHOW COLUMNS checks; runs once per request.
// Handles BOTH fresh installs and the Phase-0 → Phase-1 role upgrade
// (ENUM('admin','staff') → ENUM('super_admin','counselor','editor')).
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/log_helper.php';

function ensure_multiuser_schema($db) {
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        // users.role — install fresh, or upgrade the Phase-0 enum in place
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'role'")->fetch();
        if (!$col) {
            $db->exec("ALTER TABLE users ADD COLUMN role ENUM('super_admin','counselor','editor') NOT NULL DEFAULT 'counselor'");
        } elseif (strpos((string) $col['Type'], 'super_admin') === false) {
            // Legacy Phase-0 enum — convert data before widening the column
            $db->exec("UPDATE users SET role = 'super_admin' WHERE role = 'admin'");
            $db->exec("UPDATE users SET role = 'counselor' WHERE role = 'staff'");
            $db->exec("ALTER TABLE users MODIFY COLUMN role ENUM('super_admin','counselor','editor') NOT NULL DEFAULT 'counselor'");
        }

        // users.full_name
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'full_name'")->fetch();
        if (!$col) {
            $db->exec("ALTER TABLE users ADD COLUMN full_name VARCHAR(100) NULL AFTER username");
            $db->exec("UPDATE users SET full_name = username WHERE full_name IS NULL OR full_name = ''");
        }

        // users.is_active
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'is_active'")->fetch();
        if (!$col) {
            $db->exec("ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1");
        }

        // users.session_version
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'session_version'")->fetch();
        if (!$col) {
            $db->exec("ALTER TABLE users ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0");
        }

        // audit_log
        $db->exec("CREATE TABLE IF NOT EXISTS audit_log (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id INT NULL,
            username VARCHAR(50) NOT NULL DEFAULT '',
            action VARCHAR(64) NOT NULL,
            entity VARCHAR(64) NULL,
            entity_id INT NULL,
            detail JSON NULL,
            ip_hash CHAR(64) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        // leads.version (optimistic locking)
        $col = $db->query("SHOW COLUMNS FROM leads LIKE 'version'")->fetch();
        if (!$col) {
            $db->exec("ALTER TABLE leads ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 0");
        }
    } catch (Exception $e) {
        error_log('[migrate] ' . $e->getMessage());
        log_notify('[migrate] failed: ' . $e->getMessage());
    }
}

function ensure_auth_schema($db) {
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        // users.email (unique login identifier) — seeded for legacy rows
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'email'")->fetch();
        if (!$col) {
            $db->exec("ALTER TABLE users ADD COLUMN email VARCHAR(190) NULL AFTER username");
            $db->exec("ALTER TABLE users ADD UNIQUE KEY email_unique (email)");
            // Legacy rows: main admin gets the real mailbox; others get username-based seeds
            $db->exec("UPDATE users SET email = 'applications@headeducare.com' WHERE id = 1 AND (email IS NULL OR email = '')");
            $db->exec("UPDATE users SET email = CONCAT(REPLACE(username, ' ', ''), '@headeducare.com') WHERE email IS NULL OR email = ''");
        }

        // login security columns
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'last_login_at'")->fetch();
        if (!$col) $db->exec("ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL");
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'last_login_ip'")->fetch();
        if (!$col) $db->exec("ALTER TABLE users ADD COLUMN last_login_ip VARCHAR(45) NULL");
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'failed_login_attempts'")->fetch();
        if (!$col) $db->exec("ALTER TABLE users ADD COLUMN failed_login_attempts INT UNSIGNED NOT NULL DEFAULT 0");
        $col = $db->query("SHOW COLUMNS FROM users LIKE 'lockout_until'")->fetch();
        if (!$col) $db->exec("ALTER TABLE users ADD COLUMN lockout_until DATETIME NULL");

        // pending_email_changes (OTP-verified email changes)
        $db->exec("CREATE TABLE IF NOT EXISTS pending_email_changes (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id INT UNSIGNED NOT NULL,
            new_email VARCHAR(190) NOT NULL,
            code_hash CHAR(64) NOT NULL,
            expires_at DATETIME NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY user_unique (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        // password_resets
        $db->exec("CREATE TABLE IF NOT EXISTS password_resets (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            email VARCHAR(190) NOT NULL,
            token_hash CHAR(64) NOT NULL,
            expires_at DATETIME NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_email (email),
            KEY idx_token (token_hash)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    } catch (Exception $e) {
        error_log('[migrate-auth] ' . $e->getMessage());
        log_notify('[migrate-auth] failed: ' . $e->getMessage());
    }
}
