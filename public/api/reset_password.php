<?php
// ─────────────────────────────────────────────────────────────────────────────
// Reset password — consumes the emailed token.
//   POST /api/reset_password.php {token, new_password}
//
// Security properties:
// - Token looked up by SHA-256 hash (raw token never stored)
// - expires_at > NOW() enforced server-side
// - Sets password (bcrypt cost 12), deletes the used token AND all other
//   tokens for that email, resets failed-login counters, bumps
//   session_version so every existing session of the user is signed out
// - Generic error responses (invalid vs expired indistinguishable)
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/log_helper.php';
require_once __DIR__ . '/rate_limit.php';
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

// Brute-force guard on token guessing: 10 tries / 15 min per IP
if (!rate_limit_check($db, 'pwreset-verify', 10, 900, $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0')) {
    http_response_code(429);
    echo json_encode(["error" => "Too many attempts. Please try again later."]);
    exit();
}

$input = json_decode(file_get_contents('php://input'), true);
$token = isset($input['token']) ? trim((string) $input['token']) : '';
$newPassword = isset($input['new_password']) ? trim((string) $input['new_password']) : '';
$confirmPassword = isset($input['confirm_password']) ? trim((string) $input['confirm_password']) : '';

if (empty($token) || strlen($newPassword) < 6) {
    http_response_code(400);
    echo json_encode(["error" => "A valid token and a password of at least 6 characters are required."]);
    exit();
}

// Server-side confirmation match (keys must align exactly with the client:
// new_password + confirm_password, both trimmed)
if ($newPassword !== $confirmPassword) {
    http_response_code(400);
    echo json_encode(["error" => "Passwords do not match."]);
    exit();
}

$tokenHash = hash('sha256', $token);

// Expiry enforced SQL-side (expires_at vs NOW() — both UTC after the
// session timezone alignment in db.php) — immune to any PHP/MySQL TZ drift
$stmt = $db->prepare("SELECT pr.email, pr.expires_at FROM password_resets pr WHERE pr.token_hash = ? AND pr.expires_at > NOW()");
$stmt->execute([$tokenHash]);
$request = $stmt->fetch();

if (!$request) {
    http_response_code(400);
    echo json_encode(["error" => "Invalid or expired reset link. Please request a new one."]);
    exit();
}

$email = $request['email'];

$stmt = $db->prepare("SELECT id, is_active FROM users WHERE email = ?");
$stmt->execute([$email]);
$user = $stmt->fetch();

if (!$user || !(int) $user['is_active']) {
    http_response_code(400);
    echo json_encode(["error" => "Invalid or expired reset link. Please request a new one."]);
    exit();
}

// Apply the new password + revoke all sessions of that user + clear lockout state
$stmt = $db->prepare("UPDATE users SET password = ?, session_version = session_version + 1, failed_login_attempts = 0, lockout_until = NULL WHERE id = ?");
$stmt->execute([password_hash($newPassword, PASSWORD_BCRYPT, ['cost' => 12]), $user['id']]);

// Single use: delete the consumed token and any other outstanding tokens
$db->prepare("DELETE FROM password_resets WHERE email = ?")->execute([$email]);

audit($db, 'password.reset_completed', 'users', (int) $user['id'], ['email' => $email]);
log_notify('[reset] password reset completed for ' . $email);

echo json_encode([
    "success" => true,
    "message" => "Password updated successfully. You can now sign in with your new password."
]);
