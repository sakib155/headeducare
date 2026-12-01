<?php
// ─────────────────────────────────────────────────────────────────────────────
// Shared logger for the notification pipeline (reCAPTCHA + email).
// Writes to /home/headeduc/logs/recaptcha.log — readable via FTP/cPanel so
// verification outcomes and email results can always be audited later.
// ─────────────────────────────────────────────────────────────────────────────

if (!defined('NOTIFY_LOG_FILE')) {
    define('NOTIFY_LOG_FILE', '/home/headeduc/logs/recaptcha.log');
}

function log_notify(string $message): void
{
    @file_put_contents(
        NOTIFY_LOG_FILE,
        '[' . date('Y-m-d H:i:s') . '] ' . $message . "\n",
        FILE_APPEND | LOCK_EX
    );
}
