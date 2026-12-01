<?php
// ─────────────────────────────────────────────────────────────────────────────
// Account Settings / Profile.
//   GET  /api/profile.php  → current profile
//   POST action=request_email_change {new_email}
//        → 6-digit OTP (10 min) emailed to the NEW address, stored hashed in
//          pending_email_changes. The users table is NOT touched until the
//          code is verified. Rate limited 3/10min per user+IP.
//   POST action=verify_email_change {code}
//        → verifies the OTP, applies the email change, emails a security
//          notice to the OLD address. Verify attempts rate limited 5/10min.
//   POST action=change_password {current_password, new_password, confirm_password}
//        → bcrypt cost 12 + sends a SECURITY ALERT email to the registered
//          email with date/time + client IP. Bumps session_version (other
//          devices signed out).
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_check.php';
require_once __DIR__ . '/log_helper.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/audit.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/mailer.php';

header('Content-Type: application/json');
$db = Database::getConnection();
ensure_multiuser_schema($db);
ensure_auth_schema($db);

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    require_auth('editor');
    $stmt = $db->prepare("SELECT id, username, full_name, email, role, last_login_at, created_at FROM users WHERE id = ?");
    $stmt->execute([$_SESSION['user_id']]);
    $user = $stmt->fetch();
    echo json_encode(["success" => true, "profile" => $user]);
    exit();
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed"]);
    exit();
}

$input = json_decode(file_get_contents('php://input'), true);
$action = $input['action'] ?? '';

// ── Step 1: request email change — issue OTP to the NEW address ─────────────
if ($action === 'request_email_change') {
    require_auth('editor');
    log_notify('[profile] step: entered request_email_change');

    $newEmail = isset($input['new_email']) ? trim(strtolower($input['new_email'])) : '';

    if (empty($newEmail) || !filter_var($newEmail, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(["error" => "Please enter a valid email address."]);
        exit();
    }

    try {
        // Code-request spam guard: 3 per user+IP per 10 minutes
        if (!rate_limit_check($db, 'email-change-req', 3, 600, $_SESSION['user_id'] . '|' . ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'))) {
            http_response_code(429);
            echo json_encode(["error" => "Too many verification requests. Please wait a few minutes."]);
            exit();
        }

        // Uniqueness: taken by ANOTHER user? (re-checked again at verify time)
        $stmt = $db->prepare("SELECT id FROM users WHERE email = ? AND id != ?");
        $stmt->execute([$newEmail, $_SESSION['user_id']]);
        if ($stmt->fetch()) {
            http_response_code(409);
            echo json_encode(["error" => "That email address is already in use by another account."]);
            exit();
        }

        // Same email as current → nothing to verify
        if ($newEmail === strtolower((string) ($_SESSION['email'] ?? ''))) {
            http_response_code(400);
            echo json_encode(["error" => "That is already your current email address."]);
            exit();
        }

        // 6-digit OTP — only the SHA-256 hash is stored, raw code lives in the email
        $code = (string) random_int(100000, 999999);
        $codeHash = hash('sha256', $code);

        // One pending change per user: replace any previous one
        $db->prepare("DELETE FROM pending_email_changes WHERE user_id = ?")->execute([$_SESSION['user_id']]);
        $stmt = $db->prepare("INSERT INTO pending_email_changes (user_id, new_email, code_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))");
        $stmt->execute([$_SESSION['user_id'], $newEmail, $codeHash]);
        log_notify('[profile] step: pending row stored');

        $sent = send_email_change_code($newEmail, $code);
        log_notify('[profile] step: code email dispatched (' . ($sent ? 'sent' : 'FAILED') . ')');

        audit($db, 'profile.email_change_requested', 'users', (int) $_SESSION['user_id'], ['new_email' => $newEmail]);

        echo json_encode([
            "success" => true,
            "message" => "Verification code sent to {$newEmail}. It expires in 10 minutes." . ($sent ? "" : " (Note: email delivery is delayed — try again shortly if it does not arrive.)"),
            "new_email" => $newEmail
        ]);
        exit();
    } catch (Throwable $e) {
        log_notify('[profile] request_email_change EXC: ' . get_class($e) . ' ' . $e->getMessage() . ' @ line ' . $e->getLine());
        http_response_code(500);
        echo json_encode(["error" => "Server error while requesting the email change."]);
        exit();
    }
}

// ── Step 2: verify OTP and apply the email change ────────────────────────────
if ($action === 'verify_email_change') {
    require_auth('editor');

    $code = isset($input['code']) ? preg_replace('/\D/', '', (string) $input['code']) : '';

    if (strlen($code) !== 6) {
        http_response_code(400);
        echo json_encode(["error" => "Enter the 6-digit verification code."]);
        exit();
    }

    // Code-guessing guard: 5 verification attempts per user+IP per 10 minutes
    if (!rate_limit_check($db, 'email-change-verify', 5, 600, $_SESSION['user_id'] . '|' . ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'))) {
        http_response_code(429);
        echo json_encode(["error" => "Too many verification attempts. Please wait a few minutes."]);
        exit();
    }

    $stmt = $db->prepare("SELECT new_email, code_hash, expires_at FROM pending_email_changes WHERE user_id = ?");
    $stmt->execute([$_SESSION['user_id']]);
    $pending = $stmt->fetch();

    if (!$pending || strtotime($pending['expires_at']) <= time() || !hash_equals($pending['code_hash'], hash('sha256', $code))) {
        http_response_code(400);
        echo json_encode(["error" => "Invalid or expired verification code. Request a new one."]);
        exit();
    }

    $newEmail = $pending['new_email'];
    $oldEmail = $_SESSION['email'] ?? '';

    // Final uniqueness check (the address may have been claimed mid-flow)
    $stmt = $db->prepare("SELECT id FROM users WHERE email = ? AND id != ?");
    $stmt->execute([$newEmail, $_SESSION['user_id']]);
    if ($stmt->fetch()) {
        $db->prepare("DELETE FROM pending_email_changes WHERE user_id = ?")->execute([$_SESSION['user_id']]);
        http_response_code(409);
        echo json_encode(["error" => "That email address was claimed by another account while you waited. Start again."]);
        exit();
    }

    // Apply
    $stmt = $db->prepare("UPDATE users SET email = ?, username = ? WHERE id = ?");
    $stmt->execute([$newEmail, $newEmail, $_SESSION['user_id']]);
    $db->prepare("DELETE FROM pending_email_changes WHERE user_id = ?")->execute([$_SESSION['user_id']]);

    $_SESSION['email'] = $newEmail;
    $_SESSION['username'] = $newEmail;

    audit($db, 'profile.email_changed', 'users', (int) $_SESSION['user_id'], ['old' => $oldEmail, 'new' => $newEmail]);

    // Confirmation security notice to the OLD address (best effort)
    if ($oldEmail && $oldEmail !== $newEmail) {
        send_email_change_notice($oldEmail, $newEmail);
    }

    echo json_encode([
        "success" => true,
        "message" => "Email address updated successfully. A confirmation notice was sent to your previous address.",
        "user" => ["email" => $newEmail, "username" => $newEmail]
    ]);
    exit();
}

// ── Change password + security alert email ───────────────────────────────────
if ($action === 'change_password') {
    require_auth('editor');

    $current = isset($input['current_password']) ? (string) $input['current_password'] : '';
    $new = isset($input['new_password']) ? (string) $input['new_password'] : '';
    $confirm = isset($input['confirm_password']) ? (string) $input['confirm_password'] : '';

    if (strlen($new) < 8) {
        http_response_code(400);
        echo json_encode(["error" => "New password must be at least 8 characters."]);
        exit();
    }
    if ($new !== $confirm) {
        http_response_code(400);
        echo json_encode(["error" => "New password and confirmation do not match."]);
        exit();
    }

    $stmt = $db->prepare("SELECT password, email FROM users WHERE id = ?");
    $stmt->execute([$_SESSION['user_id']]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($current, $row['password'])) {
        http_response_code(401);
        echo json_encode(["error" => "Current password is incorrect."]);
        exit();
    }

    $stmt = $db->prepare("UPDATE users SET password = ?, session_version = session_version + 1 WHERE id = ?");
    $stmt->execute([password_hash($new, PASSWORD_BCRYPT, ['cost' => 12]), $_SESSION['user_id']]);

    // Refresh the current session so THIS device survives the version bump
    $stmt = $db->prepare("SELECT session_version FROM users WHERE id = ?");
    $stmt->execute([$_SESSION['user_id']]);
    $_SESSION['session_version'] = (int) $stmt->fetch()['session_version'];

    // SECURITY ALERT to the registered email (date/time + client IP)
    date_default_timezone_set('Asia/Dhaka');
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    send_password_alert_email($row['email'], $ip);

    audit($db, 'profile.password_changed', 'users', (int) $_SESSION['user_id']);

    echo json_encode([
        "success" => true,
        "message" => "Password updated successfully. A security alert has been sent to your email, and your other devices have been signed out."
    ]);
    exit();
}

http_response_code(400);
echo json_encode(["error" => "Unknown action"]);
