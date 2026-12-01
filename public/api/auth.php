<?php
// ─────────────────────────────────────────────────────────────────────────────
// Admin authentication — email login, per-account lockout, last-login tracking.
//   POST /api/auth.php                          → login {email, password}
//   POST /api/auth.php?action=logout            → destroy session
//   GET  /api/auth.php                          → session status + role
//
// Lockout: 3 failed attempts per account → 15 minute lock (DB-enforced, so it
// holds across devices and cannot be bypassed by clearing cookies).
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/log_helper.php';
require_once __DIR__ . '/audit.php';
require_once __DIR__ . '/rate_limit.php';

header('Content-Type: application/json');

$method = $_SERVER['REQUEST_METHOD'];
$db = Database::getConnection();
ensure_multiuser_schema($db);
ensure_auth_schema($db);

$MAX_ATTEMPTS = 3;
$LOCKOUT_MINUTES = 15;
$LOCKOUT_SECONDS = $LOCKOUT_MINUTES * 60;

function client_ip() {
    return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
}

// ── Brute-force throttle on the endpoint itself (per IP, cookie-independent) ─
function login_ip_throttle($db) {
    return rate_limit_check($db, 'login-ip', 20, 900, client_ip());
}

if ($method === 'POST') {
    // Check if logging out
    $action = isset($_GET['action']) ? $_GET['action'] : '';
    if ($action === 'logout') {
        if (isset($_SESSION['user_id'])) audit($db, 'logout');
        session_unset();
        session_destroy();
        echo json_encode(["message" => "Logged out successfully"]);
        exit();
    }

    // IP-level throttle before anything else (defends the endpoint itself)
    if (!login_ip_throttle($db)) {
        http_response_code(429);
        echo json_encode(["error" => "Too many attempts. Please try again later."]);
        exit();
    }

    // Process Login (by email)
    $input = json_decode(file_get_contents('php://input'), true);
    $email = isset($input['email']) ? trim(strtolower($input['email'])) : '';
    $password = isset($input['password']) ? (string) $input['password'] : '';

    if (empty($email) || empty($password)) {
        http_response_code(400);
        echo json_encode(["error" => "Email and password are required"]);
        exit();
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(["error" => "Please enter a valid email address"]);
        exit();
    }

    $stmt = $db->prepare("SELECT * FROM users WHERE email = ?");
    $stmt->execute([$email]);
    $user = $stmt->fetch();

    // Generic failure response — never reveal whether the email exists
    $invalid = function () use ($db) {
        http_response_code(401);
        echo json_encode(["error" => "Invalid email or password"]);
        audit($db, 'login.failed');
        exit();
    };

    if (!$user || !(int) ($user['is_active'] ?? 1)) {
        $invalid();
    }

    // ── Account lockout enforcement (DB-backed, survives cookie clearing) ────
    $lockoutUntil = $user['lockout_until'] ? strtotime($user['lockout_until']) : 0;
    if ($lockoutUntil > time()) {
        $minutes = max(1, (int) ceil(($lockoutUntil - time()) / 60));
        http_response_code(429);
        echo json_encode(["error" => "Account temporarily locked due to 3 failed attempts. Try again in {$minutes} minute" . ($minutes > 1 ? 's' : '') . "."]);
        exit();
    }

    if (password_verify($password, $user['password'])) {
        // ── Success: reset counters, stamp last login ────────────────────────
        $stmt = $db->prepare("UPDATE users SET failed_login_attempts = 0, lockout_until = NULL, last_login_at = NOW(), last_login_ip = ? WHERE id = ?");
        $stmt->execute([client_ip(), $user['id']]);

        // Successful login — regenerate session ID to prevent fixation
        session_regenerate_id(true);
        $_SESSION['user_id'] = $user['id'];
        $_SESSION['username'] = $user['username'];
        $_SESSION['email'] = $user['email'];
        $_SESSION['role'] = $user['role'] ?? 'editor';
        $_SESSION['session_version'] = (int) ($user['session_version'] ?? 0);
        $_SESSION['login_time'] = time(); // absolute 12-hour session expiry anchor

        $lastLogin = $user['last_login_at']; // previous login, before this one
        audit($db, 'login');

        echo json_encode([
            "message" => "Login successful",
            "user" => [
                "id" => $user['id'],
                "username" => $user['username'],
                "email" => $user['email'],
                "full_name" => $user['full_name'] ?? $user['username'],
                "role" => $user['role'] ?? 'editor',
                "last_login_at" => $lastLogin
            ]
        ]);
        exit();
    }

    // ── Failed attempt: increment, lock at 3 ─────────────────────────────────
    $attempts = (int) $user['failed_login_attempts'] + 1;
    if ($attempts >= $MAX_ATTEMPTS) {
        $stmt = $db->prepare("UPDATE users SET failed_login_attempts = ?, lockout_until = DATE_ADD(NOW(), INTERVAL {$LOCKOUT_MINUTES} MINUTE) WHERE id = ?");
        $stmt->execute([$attempts, $user['id']]);
        log_notify("[auth] account locked: {$email} ({$attempts} attempts)");
        audit($db, 'login.locked', 'users', (int) $user['id'], ['email' => $email, 'attempts' => $attempts]);
        http_response_code(429);
        echo json_encode(["error" => "Account temporarily locked due to 3 failed attempts. Try again in {$LOCKOUT_MINUTES} minutes."]);
        exit();
    }

    $stmt = $db->prepare("UPDATE users SET failed_login_attempts = ? WHERE id = ?");
    $stmt->execute([$attempts, $user['id']]);
    log_notify("[auth] failed login: {$email} (attempt {$attempts}/{$MAX_ATTEMPTS})");

    http_response_code(401);
    echo json_encode([
        "error" => "Invalid email or password",
        "attempts_left" => $MAX_ATTEMPTS - $attempts
    ]);
    exit();
} elseif ($method === 'GET') {
    // Verify session status
    if (isset($_SESSION['user_id'])) {
        echo json_encode([
            "authenticated" => true,
            "user" => [
                "id" => $_SESSION['user_id'],
                "username" => $_SESSION['username'],
                "email" => $_SESSION['email'] ?? '',
                "role" => $_SESSION['role'] ?? 'editor',
                "login_time" => $_SESSION['login_time'] ?? null
            ]
        ]);
    } else {
        echo json_encode(["authenticated" => false]);
    }
} else {
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed"]);
}
