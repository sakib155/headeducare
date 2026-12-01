<?php
// Database Configuration
// Production cPanel MySQL configuration

define('DB_HOST', 'localhost');
define('DB_NAME', 'headeduc_headeducare');

// reCAPTCHA v3 (secret used server-side only; the site key is public client code)
define('RECAPTCHA_SECRET_KEY', '6LcI9jguAAAAAKHlz3-Wwk_fPO-2193Fe_ZMqpIK');
define('DB_USER', 'headeduc');
define('DB_PASS', '[J:8J4pS0xzd9G');

// CORS & Common Headers — restricted to production origin only
$allowed_origin = 'https://headeducare.com';
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = $_SERVER['HTTP_ORIGIN'];
    if ($origin === $allowed_origin || $origin === 'https://www.headeducare.com') {
        header("Access-Control-Allow-Origin: " . $origin);
        header("Access-Control-Allow-Credentials: true");
    }
}
header("Access-Control-Allow-Headers: Content-Type, Access-Control-Allow-Headers, Authorization, X-Requested-With");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS, PUT, DELETE, PATCH");

// Security headers on every API response (JSON — strictest CSP is safe here)
header("X-Content-Type-Options: nosniff");
header("X-Frame-Options: DENY");
header("Referrer-Policy: strict-origin-when-cross-origin");
header("Strict-Transport-Security: max-age=31536000; includeSubDomains");
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Timezone alignment — PHP and MySQL MUST agree on NOW() vs time()
// (a mismatch caused premature password-reset expiry: MySQL wrote EST
// while PHP compared in UTC — a 5-hour offset)
date_default_timezone_set('UTC');

// Session configuration — 12-hour admin session persistence
$lifetime = 12 * 60 * 60; // 43200 seconds
ini_set('session.gc_maxlifetime', $lifetime);
ini_set('session.use_only_cookies', 1);
session_set_cookie_params([
    'lifetime' => $lifetime,
    'path' => '/',
    'secure' => true,
    'httponly' => true,
    'samesite' => 'Strict'
]);

session_start();