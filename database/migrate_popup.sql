-- ─────────────────────────────────────────────────────────────────────────────
-- Pop-Up Announcement Banner table
-- NOTE: /api/popup.php self-installs this schema on first request (same
-- pattern as migrate.php), so running this file manually is optional.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS popup_banners (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(150) NOT NULL COMMENT 'Internal campaign reference name',
    image_path VARCHAR(255) NOT NULL COMMENT 'Public /uploads/ URL of the 1:1 banner',
    redirect_url VARCHAR(500) NULL COMMENT 'Where the banner click navigates (optional)',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    start_at DATETIME NULL COMMENT 'Validity start (NULL = immediately)',
    end_at DATETIME NULL COMMENT 'Validity end (NULL = no expiry)',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_active_schedule (is_active, start_at, end_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
