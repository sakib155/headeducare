<?php
// ─────────────────────────────────────────────────────────────────────────────
// SMTP / email-notification configuration — SERVER-SIDE ONLY.
// This file is blocked from web access by public/api/.htaccess (FilesMatch).
// Values may be overridden by real environment variables if the host sets
// them; otherwise the defaults below are used.
// ─────────────────────────────────────────────────────────────────────────────

define('SMTP_HOST', getenv('SMTP_HOST') ?: 'mail.headeducare.com');
define('SMTP_PORT', (int) (getenv('SMTP_PORT') ?: 465));
define('SMTP_SECURE', getenv('SMTP_SECURE') ?: 'ssl'); // 'ssl' (port 465) or 'tls' (port 587)
define('SMTP_USER', getenv('SMTP_USER') ?: 'applications@headeducare.com');
define('SMTP_PASS', getenv('SMTP_PASS') ?: ')_!PYOSA#Y0Q[lPi');
define('MAIL_FROM', getenv('MAIL_FROM') ?: SMTP_USER);
define('MAIL_FROM_NAME', getenv('MAIL_FROM_NAME') ?: 'Head Educare Website');
define('MAIL_NOTIFY_TO', getenv('MAIL_NOTIFY_TO') ?: 'applications@headeducare.com');
