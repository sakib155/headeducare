<?php
// ─────────────────────────────────────────────────────────────────────────────
// User management endpoint.
//   POST /api/users.php?action=create           → super_admin: create account
//   POST /api/users.php?action=reset_password   → super_admin: reset + kick sessions
//   POST /api/users.php?action=change_password  → any role: change OWN password
//   GET  /api/users.php                         → super_admin: list users
//   GET  /api/users.php?action=audit            → super_admin: audit trail listing
//
// Roles: super_admin > counselor > editor (hierarchical).
// Response contract: {"success": true, "user": {...}} or {"error": "..."}.
// Passwords: bcrypt cost 12. Minimum length 6. Usernames unique (DB-enforced).
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_check.php';
require_once __DIR__ . '/log_helper.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/audit.php';

header('Content-Type: application/json');
$db = Database::getConnection();
ensure_multiuser_schema($db);
ensure_auth_schema($db);

$ROLES = ['super_admin', 'counselor', 'editor'];
$MIN_PASSWORD = 6;
$MIN_PASSWORD_ERROR = "Password must be at least 6 characters.";

$method = $_SERVER['REQUEST_METHOD'];

// ── List users (super_admin) ─────────────────────────────────────────────────
// ── Guard helpers (primary admin / last active super admin) ─────────────────
function users_count_active_super_admins($db, int $exceptId = 0): int {
    $stmt = $db->prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'super_admin' AND is_active = 1 AND id != ?");
    $stmt->execute([$exceptId]);
    return (int) $stmt->fetch()['c'];
}

function users_guard_target($db, int $userId, string $action): void {
    // Primary Super Admin (id 1) can never be deleted or deactivated
    if ($userId === 1 && in_array($action, ['delete', 'toggle_active'], true)) {
        http_response_code(403);
        echo json_encode(["error" => "The primary Super Admin account cannot be {$action}d."]);
        exit();
    }
    // Never delete/deactivate the last active Super Admin
    $stmt = $db->prepare("SELECT role, is_active FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if (
        $row && $row['role'] === 'super_admin' && (int) $row['is_active'] === 1 &&
        users_count_active_super_admins($db, $userId) === 0
    ) {
        http_response_code(403);
        echo json_encode(["error" => "Cannot {$action} the last active Super Admin account."]);
        exit();
    }
}

// ── DELETE /api/users.php?id=X — REST delete (super_admin only) ──────────────
if ($method === 'DELETE') {
    require_auth('super_admin');
    $userId = isset($_GET['id']) ? (int) $_GET['id'] : 0;

    if (!$userId) {
        http_response_code(400);
        echo json_encode(["error" => "User ID is required"]);
        exit();
    }
    if ($userId === (int) $_SESSION['user_id']) {
        http_response_code(400);
        echo json_encode(["error" => "You cannot delete your own account."]);
        exit();
    }
    users_guard_target($db, $userId, 'delete');

    $stmt = $db->prepare("DELETE FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    if ($stmt->rowCount() === 0) {
        http_response_code(404);
        echo json_encode(["error" => "User not found"]);
        exit();
    }

    audit($db, 'user.deleted', 'users', $userId);
    echo json_encode(["success" => true, "message" => "User deleted"]);
    exit();
}

if ($method === 'GET' && !isset($_GET['action'])) {
    require_auth('super_admin');

    $stmt = $db->query("SELECT id, username, full_name, email, role, is_active, last_login_at, created_at FROM users ORDER BY id");
    $users = $stmt->fetchAll();

    echo json_encode(["success" => true, "users" => $users]);
    exit();
}

if ($method !== 'POST' && $method !== 'DELETE') {
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed"]);
    exit();
}

$input = json_decode(file_get_contents('php://input'), true);
$action = isset($_GET['action']) ? $_GET['action'] : ($input['action'] ?? 'create');

// ── Create account (super_admin only) ────────────────────────────────────────
if ($action === 'create') {
    require_auth('super_admin');

    // Login is strictly email + password — the username column stays in sync
    // with the email for display/back-compat purposes only.
    $full_name = isset($input['full_name']) ? trim($input['full_name']) : '';
    $email = isset($input['email']) ? trim(strtolower($input['email'])) : '';
    $password = isset($input['password']) ? (string) $input['password'] : '';
    $role = isset($input['role']) && in_array($input['role'], $ROLES, true) ? $input['role'] : 'counselor';
    $username = $email; // derived — no separate username field anymore

    if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        echo json_encode(["error" => "A valid email address is required (it is the login identifier and is used for password recovery)."]);
        exit();
    }
    if (strlen($password) < $MIN_PASSWORD) {
        http_response_code(400);
        echo json_encode(["error" => $MIN_PASSWORD_ERROR]);
        exit();
    }

    $stmt = $db->prepare("SELECT id FROM users WHERE email = ? OR username = ?");
    $stmt->execute([$email, $email]);
    if ($stmt->fetch()) {
        http_response_code(409);
        echo json_encode(["error" => "Email already taken"]);
        exit();
    }

    $stmt = $db->prepare("INSERT INTO users (username, full_name, email, password, role, is_active) VALUES (?, ?, ?, ?, ?, 1)");
    try {
        $stmt->execute([
            $username,
            $full_name !== '' ? $full_name : $username,
            $email,
            password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]),
            $role,
        ]);
    } catch (PDOException $e) {
        if ((int) $e->getCode() === 23000) {
            http_response_code(409);
            echo json_encode(["error" => "Email already taken"]);
        } else {
            http_response_code(500);
            echo json_encode(["error" => "Failed to create user"]);
        }
        exit();
    }

    $newId = (int) $db->lastInsertId();
    audit($db, 'user.created', 'users', $newId, ['username' => $username, 'role' => $role]);

    // Welcome email with login credentials (best effort — the account exists
    // even if delivery fails; the admin can use Reset Password instead)
    $welcomeSent = false;
    try {
        $welcomeSent = send_welcome_email($email, $full_name !== '' ? $full_name : $username, $role, $password);
        log_notify('[users] welcome email ' . ($welcomeSent ? 'sent' : 'send failed') . ' to ' . $email);
    } catch (Throwable $e) {
        log_notify('[users] welcome email EXC: ' . get_class($e) . ' ' . $e->getMessage() . ' @ line ' . $e->getLine());
    }

    echo json_encode([
        "success" => true,
        "welcome_email_sent" => $welcomeSent,
        "user" => ["id" => $newId, "username" => $username, "full_name" => $full_name !== '' ? $full_name : $username, "email" => $email, "role" => $role]
    ]);
    exit();
}

// ── Reset another user's password (super_admin only) ─────────────────────────
if ($action === 'reset_password') {
    require_auth('super_admin');

    $userId = isset($input['user_id']) ? (int) $input['user_id'] : 0;
    $password = isset($input['password']) ? (string) $input['password'] : '';

    // Safety guard: resetting your OWN password here would skip the
    // current-password verification — use Account Settings instead.
    if ($userId === (int) $_SESSION['user_id']) {
        http_response_code(403);
        echo json_encode(["error" => "Use Account Settings → Change Password to update your own password."]);
        exit();
    }

    if (!$userId || strlen($password) < $MIN_PASSWORD) {
        http_response_code(400);
        echo json_encode(["error" => $MIN_PASSWORD_ERROR]);
        exit();
    }

    $stmt = $db->prepare("UPDATE users SET password = ?, session_version = session_version + 1, failed_login_attempts = 0, lockout_until = NULL WHERE id = ?");
    $stmt->execute([password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $userId]);

    if ($stmt->rowCount() === 0) {
        http_response_code(404);
        echo json_encode(["error" => "User not found"]);
        exit();
    }

    audit($db, 'user.password_reset', 'users', $userId);
    echo json_encode([
        "success" => true,
        "message" => "Password reset. That user's other sessions have been signed out."
    ]);
    exit();
}

// ── Toggle account status (super_admin, not on self) ────────────────────────
// ── DELETE /api/users.php?id=X — spec-facing REST delete ─────────────────────
if ($action === 'toggle_active') {
    require_auth('super_admin');

    $userId = isset($input['user_id']) ? (int) $input['user_id'] : 0;
    if (!$userId) {
        http_response_code(400);
        echo json_encode(["error" => "User ID is required"]);
        exit();
    }
    if ($userId === (int) $_SESSION['user_id']) {
        http_response_code(400);
        echo json_encode(["error" => "You cannot disable your own account."]);
        exit();
    }

    users_guard_target($db, $userId, 'toggle_active');

    $stmt = $db->prepare("SELECT is_active FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if (!$row) {
        http_response_code(404);
        echo json_encode(["error" => "User not found"]);
        exit();
    }

    $newState = ((int) $row['is_active']) ? 0 : 1;
    // Disabling kicks all of that user's sessions via session_version
    $stmt = $db->prepare("UPDATE users SET is_active = ?, session_version = session_version + 1 WHERE id = ?");
    $stmt->execute([$newState, $userId]);

    audit($db, $newState ? 'user.enabled' : 'user.disabled', 'users', $userId);
    echo json_encode(["success" => true, "is_active" => (bool) $newState]);
    exit();
}

// ── Delete user (super_admin, not on self) ──────────────────────────────────
if ($action === 'delete') {
    require_auth('super_admin');

    $userId = isset($input['user_id']) ? (int) $input['user_id'] : 0;
    if (!$userId) {
        http_response_code(400);
        echo json_encode(["error" => "User ID is required"]);
        exit();
    }
    if ($userId === (int) $_SESSION['user_id']) {
        http_response_code(400);
        echo json_encode(["error" => "You cannot delete your own account."]);
        exit();
    }

    users_guard_target($db, $userId, 'delete');

    $stmt = $db->prepare("DELETE FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    if ($stmt->rowCount() === 0) {
        http_response_code(404);
        echo json_encode(["error" => "User not found"]);
        exit();
    }

    audit($db, 'user.deleted', 'users', $userId);
    echo json_encode(["success" => true, "message" => "User deleted"]);
    exit();
}

// ── Change own password (any authenticated role) ─────────────────────────────
if ($action === 'change_password') {
    require_auth('editor');

    $old = isset($input['old_password']) ? (string) $input['old_password'] : '';
    $new = isset($input['new_password']) ? (string) $input['new_password'] : '';

    if (strlen($new) < $MIN_PASSWORD) {
        http_response_code(400);
        echo json_encode(["error" => $MIN_PASSWORD_ERROR]);
        exit();
    }

    $stmt = $db->prepare("SELECT password FROM users WHERE id = ?");
    $stmt->execute([$_SESSION['user_id']]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($old, $row['password'])) {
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

    audit($db, 'user.password_changed', 'users', (int) $_SESSION['user_id']);
    echo json_encode([
        "success" => true,
        "message" => "Password changed. Your other sessions have been signed out."
    ]);
    exit();
}

http_response_code(400);
echo json_encode(["error" => "Unknown action"]);
