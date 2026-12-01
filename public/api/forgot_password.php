<?php
// ─────────────────────────────────────────────────────────────────────────────
// Forgot password — email-based token issuance.
//   POST /api/forgot_password.php {email}
//
// Security properties:
// - Generic success response ALWAYS (no account enumeration)
// - Token: 64 hex chars (bin2hex(random_bytes(32))); only its SHA-256 hash is
//   stored — the raw token lives exclusively in the emailed link
// - Tokens expire after 1 hour; stale tokens for the same email are purged
// - Endpoint-level rate limit: 3 requests / 15 min per email+IP (mail-bomb guard)
// - Email delivery failures do NOT reveal account existence (logged only)
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/log_helper.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/mailer.php';
require_once __DIR__ . '/audit.php';

header('Content-Type: application/json');

$db = Database::getConnection();
ensure_multiuser_schema($db);
ensure_auth_schema($db);

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed"]);
    exit();
}

// Generic response regardless of account existence (anti-enumeration)
$generic = function (int $code = 200) {
    http_response_code($code);
    echo json_encode([
        "success" => true,
        "message" => "If an account exists for that email, a password reset link has been sent. Check your inbox (and spam folder)."
    ]);
    exit();
};

$input = json_decode(file_get_contents('php://input'), true);
$email = isset($input['email']) ? trim(strtolower($input['email'])) : '';

if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    http_response_code(400);
    echo json_encode(["error" => "Please enter a valid email address"]);
    exit();
}

// Mail-bomb guard: 3 requests per email+IP per 15 minutes
if (!rate_limit_check($db, 'pwreset', 3, 900, $email . '|' . ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'))) {
    $generic(); // same generic body, no information leak
    exit();
}

$stmt = $db->prepare("SELECT id, email FROM users WHERE email = ? AND is_active = 1");
$stmt->execute([$email]);
$user = $stmt->fetch();

if ($user) {
    // Issue token: raw goes in the link, only the SHA-256 hash is stored
    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);

    // One active token per email: purge previous ones + expire in 1 hour
    $db->prepare("DELETE FROM password_resets WHERE email = ?")->execute([$email]);
    $stmt = $db->prepare("INSERT INTO password_resets (email, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))");
    $stmt->execute([$email, $tokenHash]);

    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'headeducare.com';
    $resetUrl = $scheme . '://' . $host . '/admin/reset-password?token=' . $rawToken;

    $sent = send_password_reset_email($user['email'], $resetUrl);
    if (!$sent) {
        log_notify('[forgot] delivery failed for ' . $email . ' — visitor received generic response');
    }
    audit($db, 'password.reset_requested', 'users', (int) $user['id'], ['email' => $email]);
}

$generic();
